import { AI, HALF_LENGTH, KICK, MARKING, PITCH, PLAYER, RESTART, SKILL, TACKLE, THROUGH } from '../config';
import { clamp, lerp, type Vec2 } from '../core/math';
import { planAttack } from './attack';
import { agilityOf, dribbleAgilityOf, dribbleSpeedOf, runSpeedOf, sprintSpeedOf } from './attributes';
import { timeToReachBall } from './forecast';
import { groundKick, lobKick, passSpeedToReach, shotAtGoal } from './kicks';
import {
  facePoint,
  faceVelocity,
  movePlayer,
  nearestTeamMateBehind,
  runTowards,
  spaceAround,
  STANDING_SPEED,
} from './player';
import { limitAim } from './restarts';
import { pressersWanted, shapePosition } from './tactics';
import { canTrySkill, defenderToBeat, startSkillMove } from './skill';
import { startSlideTackle, startStandingTackle } from './tackle';
import { bestAhead, playThroughBall, throughSpot } from './through';
import {
  attackDirection,
  inOwnPenaltyArea,
  isHoldingInHands,
  otherTeam,
  type Ball,
  type Player,
  type Skill,
  type TeamId,
  type World,
} from './types';

/**
 * The brains of every outfield player the keyboard isn't driving.
 *
 * It works in two stages each step:
 *
 *  1. planTeam gives every player on a team a job and a place to go:
 *       shape  - stand where the formation and tactical style say
 *       run    - make an attacking run (attack.ts chooses which)
 *       recover - race back into the shape after the ball has got behind them
 *       mark   - stay with a nearby attacker, goal-side of them
 *       chase  - go and meet a loose ball (this is how passes get intercepted)
 *       press  - close down the opponent on the ball and try to tackle
 *  2. driveOutfielder carries out one player's job, or, if they have the
 *     ball, decides whether to dribble, pass or shoot.
 *
 * How well they do any of it comes from the team's Skill.
 */

const scratch = { x: 0, y: 0 };
/** Who was closing down the ball on the previous step. */
const wasPressing = new Set<Player>();

export function planTeam(world: World, team: TeamId): void {
  const { ball, players } = world;
  const state = world.teams[team];

  // Everyone starts with their place in the team's shape.
  for (const player of players) {
    if (player.team !== team || !player.slot) continue;
    if (player.job === 'press') wasPressing.add(player);
    else wasPressing.delete(player);
    player.job = 'shape';
    player.move = 'none';
    player.sprintRun = false;
    shapePosition(team, state, player.slot, ball, player.goTo);
  }

  // With the ball, some players leave the shape to make attacking runs.
  // Without it, the defenders pick up whoever is running at them.
  if (state.hasBall) planAttack(world, team);
  else markRunners(world, team);
  if (world.restart?.kind === 'throwIn' && world.restart.team === team) offerForThrowIn(world, team);

  // Nobody hunts the ball while play is stopped.
  if (world.phase !== 'play' || ball.owner?.team === team) return;

  if (!ball.owner) {
    // Don't get in the way of a team-mate's shot.
    if (ball.isShot && ball.lastKicker?.team === team) return;

    // A through-ball is for the player it was played to: they sprint to the
    // first place they can meet it.
    const runner = ball.runOnto;
    if (runner && runner.team === team && runner !== world.controlled) {
      runner.job = 'chase';
      runner.sprintRun = !runner.exhausted;
      timeToReachBall(ball, runner, sprintSpeedOf(runner, false), state.skill.anticipates, runner.goTo);
      return;
    }

    // A through-ball against them catches a team on its heels: for a moment
    // nobody sets off after it. (Anyone marking the runner still goes with them.)
    if (runner && runner.team !== team && ball.looseFor < THROUGH.caughtOut) return;

    // Loose ball: whoever can get there first goes for it. The player on the
    // keyboard is left out, so a team-mate always backs the user up.
    let chaser: Player | null = null;
    let soonest = Infinity;
    for (const player of players) {
      if (player.team !== team || !player.slot || player === world.controlled) continue;
      if (player === ball.lastKicker && ball.pickupLock > 0) continue;

      const speed = runSpeedOf(player);
      const time = timeToReachBall(ball, player, speed, state.skill.anticipates, scratch);
      if (time < soonest) {
        soonest = time;
        chaser = player;
      }
    }
    if (chaser) {
      chaser.job = 'chase';
      timeToReachBall(ball, chaser, runSpeedOf(chaser), state.skill.anticipates, chaser.goTo);
    }
    return;
  }

  // An opponent has it: the nearest player closes them down, and a second
  // (if the team's style asks for one) covers behind. The user's player
  // counts as one of them if they are among the nearest.
  if (isHoldingInHands(ball)) return;
  trackBack(world, team);
  const wanted = Math.min(pressersWanted(team, state, ball), AI.maxPressers);
  const direction = attackDirection(team);
  for (let i = 0; i < wanted; i++) {
    const covering = i > 0;
    let nearest: Player | null = null;
    let nearestDistance = Infinity;
    for (const player of players) {
      if (player.team !== team || !player.slot || player.job === 'press') continue;
      const behindTheBall = (player.pos.x - ball.pos.x) * direction > 1;
      // Only one player chases. Cover has to come from the goal side of the ball.
      if (covering && behindTheBall) continue;
      // Whoever is already on the job keeps it unless someone is clearly
      // closer. Chasing from behind counts against a player, so that a
      // defender who is in front of the ball steps in instead.
      let distance = Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y);
      if (wasPressing.has(player)) distance -= AI.pressSwitchMargin;
      if (behindTheBall) distance += AI.pressFromBehindPenalty;
      if (distance < nearestDistance) {
        nearest = player;
        nearestDistance = distance;
      }
    }
    if (!nearest) break;
    nearest.job = 'press';

    if (covering) {
      // Stands off between the ball and the goal, ready to step in if the first is beaten.
      const goalX = -direction * HALF_LENGTH;
      const toGoal = Math.hypot(goalX - ball.pos.x, ball.pos.y) || 1;
      nearest.goTo.x = ball.pos.x + ((goalX - ball.pos.x) / toGoal) * AI.coverDistance;
      nearest.goTo.y = ball.pos.y + (-ball.pos.y / toGoal) * AI.coverDistance;
      nearest.sprintRun = false;
      continue;
    }

    // Head for where the player on the ball is going, not where they are.
    nearest.goTo.x = ball.pos.x + ball.owner.vel.x * AI.pressLead;
    nearest.goTo.y = ball.pos.y + ball.owner.vel.y * AI.pressLead;

    // Chasing someone who is getting away: sprint, then ease off on arrival.
    // Someone standing on the ball or coming towards them is closed down at a run.
    const away = Math.hypot(ball.pos.x - nearest.pos.x, ball.pos.y - nearest.pos.y) || 1;
    const fleeingAt =
      (ball.owner.vel.x * (ball.pos.x - nearest.pos.x) + ball.owner.vel.y * (ball.pos.y - nearest.pos.y)) / away;
    const farEnough = away >= (nearest.sprinting ? AI.pressSprintUntil : AI.pressSprintDistance);
    nearest.sprintRun =
      farEnough && fleeingAt >= AI.pressSprintWhenFleeing && !nearest.exhausted && nearest !== world.controlled;
  }
}

/** Sends the nearest team-mate to stand just infield of a throw-in. */
function offerForThrowIn(world: World, team: TeamId): void {
  const { spot, taker } = world.restart!;
  // Until the thrower has been chosen, assume it will be whoever is nearest the spot.
  const thrower = taker ?? nearestTeamMateTo(world, null, team, spot.x, spot.y);
  const { infield, back } = AI.throwInSupport;
  const x = clamp(spot.x - attackDirection(team) * back, -HALF_LENGTH + 1, HALF_LENGTH - 1);
  const y = spot.y - Math.sign(spot.y) * infield;

  let helper: Player | null = null;
  let nearest = Infinity;
  for (const player of world.players) {
    if (player.team !== team || !player.slot || player === thrower) continue;
    const distance = Math.hypot(player.pos.x - x, player.pos.y - y);
    if (distance < nearest) {
      helper = player;
      nearest = distance;
    }
  }
  if (!helper) return;

  helper.job = 'run';
  helper.sprintRun = false;
  helper.goTo.x = x;
  helper.goTo.y = y;
}

/**
 * Anyone the ball has gone past gets back into the team's shape as fast as
 * they can, sprinting if it is a long way. Strikers stay up the pitch.
 */
function trackBack(world: World, team: TeamId): void {
  const direction = attackDirection(team);

  for (const player of world.players) {
    if (player.team !== team || !player.slot || player.slot.role === 'striker') continue;
    // A marker is already going flat out with their attacker.
    if (player.job === 'mark') continue;

    const beatenBy = (player.pos.x - world.ball.pos.x) * direction;
    if (beatenBy < AI.recoverWhenBeatenBy) continue;

    player.job = 'recover';
    const distance = Math.hypot(player.goTo.x - player.pos.x, player.goTo.y - player.pos.y);
    // Once sprinting, keep going until nearly there, as with attacking runs.
    const farEnough = player.sprinting ? distance > 1 : distance >= AI.recoverSprintDistance;
    player.sprintRun = farEnough && !player.exhausted && player !== world.controlled;
  }
}

/**
 * Each defender, and each midfielder once the attack is near enough to goal,
 * picks up an attacker near their position and goes with them at full
 * pace, staying between them and the goal. How wide they look and how
 * tightly they stick comes from the team's Skill. This is what makes a decoy run
 * work: the defender who follows it leaves a gap behind.
 *
 * An attacker close to goal or running in behind is picked up by whoever is
 * nearest, midfielders and wingers included, who then tracks back with them.
 */
/** The attackers worth marking, and the players who already have one to mark. */
const threats: Player[] = [];
const marking = new Set<Player>();

function markRunners(world: World, team: TeamId): void {
  const { skill } = world.teams[team];
  const ownGoalX = -attackDirection(team) * HALF_LENGTH;
  const fromOwnGoal = (attacker: Player) => Math.hypot(attacker.pos.x - ownGoalX, attacker.pos.y);

  // The most dangerous attackers, the ones nearest the goal, get their marker first.
  threats.length = 0;
  for (const attacker of world.players) {
    if (attacker.team !== team && attacker.slot && attacker !== world.ball.owner) threats.push(attacker);
  }
  threats.sort((a, b) => fromOwnGoal(a) - fromOwnGoal(b));
  marking.clear();

  for (const attacker of threats) {
    // Midfielders leave attackers alone until they are near enough to goal to
    // be a threat. One who is nearer still, or running in behind, is dangerous:
    // wingers come back for them too, and everyone looks further.
    const midfieldersHelp = fromOwnGoal(attacker) <= MARKING.midfieldersMarkWithin;
    const dangerous = fromOwnGoal(attacker) <= MARKING.dangerWithin || isRunningForward(world, attacker);

    // Whoever's place in the team's shape is nearest to this attacker picks
    // them up. Your own player is left out: someone else covers while you roam.
    let marker: Player | null = null;
    let nearest: number = dangerous ? skill.markRadius * MARKING.dangerReach : skill.markRadius;
    for (const defender of world.players) {
      if (defender.team !== team || marking.has(defender) || defender === world.controlled) continue;
      const role = defender.slot?.role;
      const atTheBack = role === 'centreBack' || role === 'fullBack';
      const helping = role === 'midfielder' ? midfieldersHelp || dangerous : role === 'winger' && dangerous;
      if (!atTheBack && !helping) continue;

      // Measured from their place in the shape, or for a dangerous attacker
      // from wherever they are now, if that is nearer.
      let distance = Math.hypot(attacker.pos.x - defender.goTo.x, attacker.pos.y - defender.goTo.y);
      if (dangerous) {
        distance = Math.min(distance, Math.hypot(attacker.pos.x - defender.pos.x, attacker.pos.y - defender.pos.y));
      }
      if (distance < nearest) {
        marker = defender;
        nearest = distance;
      }
    }
    if (!marker) continue;
    marking.add(marker);
    marker.job = 'mark';

    // Where the attacker is about to be, then a step from there towards the middle of the goal.
    anticipate(world, attacker, scratch);
    const attackerX = scratch.x;
    const attackerY = scratch.y;
    const toGoal = Math.hypot(ownGoalX - attackerX, attackerY) || 1;
    const markX = attackerX + ((ownGoalX - attackerX) / toGoal) * MARKING.goalSide;
    const markY = attackerY - (attackerY / toGoal) * MARKING.goalSide;
    marker.goTo.x = lerp(marker.goTo.x, markX, skill.markTightness);
    marker.goTo.y = lerp(marker.goTo.y, markY, skill.markTightness);

    // Left behind by a run: sprint to catch up, as when tracking back.
    const adrift = Math.hypot(marker.goTo.x - marker.pos.x, marker.goTo.y - marker.pos.y);
    const farEnough = marker.sprinting ? adrift > 1 : adrift >= MARKING.sprintWhenAdrift;
    marker.sprintRun = farEnough && !marker.exhausted && marker !== world.controlled;
  }
}

/** Is this attacker on one of the runs that goes in behind (see attack.ts)? */
function isRunningForward(world: World, attacker: Player): boolean {
  if (attacker.job !== 'run' || attacker === world.controlled) return false;
  return attacker.move === 'overlap' || attacker.move === 'decoy' || attacker.move === 'cross';
}

/**
 * Where an attacker will be in MARKING.lookAhead seconds. One making a run is
 * read as going flat out to where the run ends; anyone else as carrying on
 * the way they are moving.
 */
function anticipate(world: World, attacker: Player, out: Vec2): void {
  if (attacker.job === 'run' && attacker !== world.controlled) {
    const runX = attacker.goTo.x - attacker.pos.x;
    const runY = attacker.goTo.y - attacker.pos.y;
    const left = Math.hypot(runX, runY) || 1;
    const covered = Math.min(left, sprintSpeedOf(attacker, false) * MARKING.lookAhead);
    out.x = attacker.pos.x + (runX / left) * covered;
    out.y = attacker.pos.y + (runY / left) * covered;
    return;
  }
  out.x = attacker.pos.x + attacker.vel.x * MARKING.lookAhead;
  out.y = attacker.pos.y + attacker.vel.y * MARKING.lookAhead;
}

export function driveOutfielder(world: World, player: Player, dt: number): void {
  const { ball } = world;
  const { skill } = world.teams[player.team];

  if (ball.owner === player) {
    playTheBall(world, player, skill, dt);
    return;
  }

  // Holding shape is done at a jog, and only once the player's place in it
  // has moved far enough to be worth following. Going for the ball is flat out.
  const holdingShape = player.job === 'shape';
  if (holdingShape && staysPut(world, player)) {
    movePlayer(player, STANDING_STILL, PLAYER.runSpeed, dt);
    facePoint(player, ball.pos, dt);
    return;
  }
  const effort = holdingShape ? AI.jogEffort : 1;
  const speed = player.sprinting ? sprintSpeedOf(player, false) : runSpeedOf(player) * effort;
  // The same momentum at sprinting pace as the player you control has.
  runTowards(player, player.goTo, speed, dt, agilityOf(player));

  if (Math.hypot(player.vel.x, player.vel.y) > STANDING_SPEED) faceVelocity(player, dt);
  else facePoint(player, ball.pos, dt);

  if (player.job === 'press') tryToTackle(world, player, skill);
}

/**
 * Decides whether a player holding the shape should stand still this step.
 * Once they reach their place they settle, and stay settled until it has
 * drifted further away than their slack allows.
 */
function staysPut(world: World, player: Player): boolean {
  const { ball } = world;
  const offPlace = Math.hypot(player.goTo.x - player.pos.x, player.goTo.y - player.pos.y);
  const fromBall = Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y);
  const slack = AI.shapeSlack + AI.shapeSlackPerMetre * fromBall;

  // An attacker caught beyond the offside line always comes back.
  const state = world.teams[player.team];
  const fromOwnGoal = player.pos.x * attackDirection(player.team) + HALF_LENGTH;
  const offside = state.hasBall && fromOwnGoal > state.offsideLine;

  if (offPlace < ARRIVED) player.settled = true;
  else if (offPlace > slack || offside) player.settled = false;
  return player.settled;
}

/** Close enough to a target position to count as being there, in metres. */
const ARRIVED = 0.75;
const STANDING_STILL = { x: 0, y: 0 };

/**
 * A presser close enough to the ball has a go, as often and as reliably as
 * their skill allows. The wait between attempts is shared by the whole team,
 * so the player on the ball faces one challenge at a time, not a queue of them.
 */
function tryToTackle(world: World, player: Player, skill: Skill): void {
  const { ball } = world;
  const state = world.teams[player.team];
  if (player.action !== 'none' || player.tackleCooldown > 0 || state.tackleCooldown > 0) return;

  const offsetX = ball.pos.x - player.pos.x;
  const offsetY = ball.pos.y - player.pos.y;
  const distance = Math.hypot(offsetX, offsetY);

  // Someone standing on the ball is a sitting duck: walk up and take it.
  if (ball.heldStillFor >= AI.dawdleTime) {
    if (distance > TACKLE.standingReach * AI.tackleRange) return;
    player.tackleCooldown = state.tackleCooldown = skill.tackleCooldown * AI.dawdleTackleCooldown;
    startStandingTackle(player);
    return;
  }

  // From a few metres out the only way to reach the ball is to slide. It is a
  // gamble: miss, and they are on the floor while the attacker runs on.
  if (distance >= AI.slideFrom && distance <= AI.slideTo) {
    player.tackleCooldown = state.tackleCooldown = skill.tackleCooldown;
    if (Math.random() < skill.slideChance) {
      startSlideTackle(player, ball);
    }
    return;
  }

  if (distance > TACKLE.standingReach * AI.tackleRange) return;

  player.tackleCooldown = state.tackleCooldown = skill.tackleCooldown;
  if (Math.random() < skill.tackleChance) startStandingTackle(player);
}

/** A computer-controlled player on the ball: shoot if close, pass if stuck, otherwise carry it forward. */
function playTheBall(world: World, player: Player, skill: Skill, dt: number): void {
  const { ball } = world;
  const direction = attackDirection(player.team);
  const goalX = direction * HALF_LENGTH;
  const settled = ball.ownedFor >= skill.decisionTime;

  const fromGoal = Math.hypot(goalX - ball.pos.x, ball.pos.y);

  if (settled && wantsToShoot(world, player, fromGoal, dt)) {
    takeShot(world, player, goalX);
    return;
  }

  // A team-mate running in behind: slip it through for them, if they see it.
  if (settled && Math.random() < (THROUGH.spotsPerSecond * player.attributes.vision * dt) / 100) {
    if (throughToRunner(world, player)) return;
  }

  if (settled && isUnderPressure(world, player)) {
    // Closed down: play it forward if possible, back if not, and failing
    // that go long rather than be caught with it.
    if (passToTeamMate(world, player, AI.forwardPassGain)) return;
    if (passToTeamMate(world, player, -AI.maxBackPass)) return;
    // Near their goal a long ball would only go out for a goal kick, so
    // there they keep hold of it and try to get a shot away.
    const nearTheirGoal = (goalX - ball.pos.x) * direction <= AI.noClearanceWithin;
    if (!nearTheirGoal) {
      clearUpField(world, player);
      return;
    }
  }
  if (settled && ball.ownedFor >= skill.holdTime) {
    // Time on the ball: only a forward pass is worth giving it up for.
    // Otherwise keep carrying it, so a break isn't wasted by passing backwards.
    if (passToTeamMate(world, player, AI.forwardPassGain)) return;
  }

  // Someone in the way: now and then, try to beat them with a step-over.
  if (canTrySkill(world, player) && Math.random() < SKILL.computerTriesPerSecond * dt && defenderToBeat(world, player)) {
    startSkillMove(world, player, player.facing);
    return;
  }

  // Carry it towards goal, drifting in from the wings.
  scratch.x = goalX;
  scratch.y = player.pos.y * 0.5;
  runTowards(player, scratch, dribbleSpeedOf(player), dt, dribbleAgilityOf(player));
  faceVelocity(player, dt);
}

/** A shot at one side of the goal or the other. How close it gets is down to the dice. */
function takeShot(world: World, player: Player, goalX: number): void {
  const power = lerp(0.45, 0.8, Math.random());
  const targetY = (Math.random() < 0.5 ? -1 : 1) * KICK.shotCornerOffset;
  shotAtGoal(world.ball, player, goalX, targetY, power);
}

/**
 * With nobody in the way they run on and shoot from close in. A defender in
 * front of them forces the decision: inside the box that means shooting now.
 * Further out it is occasionally a try from range, likelier the nearer they
 * are and the harder they can hit it, and rare when the way ahead is clear.
 */
function wantsToShoot(world: World, player: Player, distance: number, dt: number): boolean {
  if (distance <= AI.shootCloseRange) return true;
  if (distance >= AI.longShotRange) return false;

  const blocked = isUnderPressure(world, player);
  if (distance <= AI.shootRange) return blocked;

  const closeness = (AI.longShotRange - distance) / (AI.longShotRange - AI.shootRange);
  const power = player.attributes.shooting.power / 100;
  const temptation = blocked ? 1 : AI.longShotWhenClear;
  return Math.random() < AI.longShotChance * temptation * closeness * power * dt;
}

/** A computer-controlled player taking a kick-off, throw-in, corner or free kick. */
export function takeSetPiece(world: World, player: Player): void {
  const { ball, restart } = world;

  if (restart?.kind === 'kickOff') {
    // Simply rolled back to the nearest team-mate.
    const support = nearestTeamMateBehind(world, player);
    if (support) {
      kickAlongGround(ball, player, support.pos.x, support.pos.y);
      return;
    }
  }

  if (restart?.kind === 'corner') {
    // Crossed to whoever is nearest the penalty spot, or to the spot itself.
    const spotX = attackDirection(player.team) * (HALF_LENGTH - PITCH.penaltySpotDistance);
    const target = nearestTeamMateTo(world, player, player.team, spotX, 0);
    const inTheBox = target !== null && inOwnPenaltyArea(otherTeam(player.team), target.pos.x, target.pos.y);
    const offsetX = (inTheBox ? target.pos.x : spotX) - ball.pos.x;
    const offsetY = (inTheBox ? target.pos.y : 0) - ball.pos.y;
    const angle = limitAim(restart, Math.atan2(offsetY, offsetX));
    lobKick(ball, player, angle, Math.hypot(offsetX, offsetY), true);
    return;
  }

  // Throw-ins and free kicks go to the nearest team-mate who is free.
  const receiver = freeTeamMate(world, player);

  // A thrower holds on for a moment if the team-mate coming short isn't there yet.
  if (restart?.kind === 'throwIn' && restart.waited < RESTART.computerDelay + AI.throwInPatience) {
    const isShort = receiver !== null && distanceBetween(receiver, player) <= AI.shortThrow;
    if (!isShort) return;
  }

  if (receiver) {
    kickAlongGround(ball, player, receiver.pos.x, receiver.pos.y);
    return;
  }

  if (restart?.kind !== 'throwIn') {
    clearUpField(world, player);
    return;
  }

  // Nobody free: lob it to the nearest team-mate anyway, or straight infield if there is nobody in range.
  const nearest = nearestTeamMateTo(world, player, player.team, ball.pos.x, ball.pos.y);
  const offsetX = nearest ? nearest.pos.x - ball.pos.x : 0;
  const offsetY = nearest ? nearest.pos.y - ball.pos.y : -Math.sign(ball.pos.y);
  const distance = Math.hypot(offsetX, offsetY);
  const inRange = nearest !== null && distance <= AI.maxPassDistance;
  lobKick(ball, player, Math.atan2(offsetY, offsetX), inRange ? distance : AI.throwInDistance);
}

function distanceBetween(a: Player, b: Player): number {
  return Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
}

function kickAlongGround(ball: Ball, kicker: Player, toX: number, toY: number): void {
  const offsetX = toX - ball.pos.x;
  const offsetY = toY - ball.pos.y;
  groundKick(ball, kicker, Math.atan2(offsetY, offsetX), passSpeedToReach(Math.hypot(offsetX, offsetY)));
}

/** The outfield player of `team` nearest a point, leaving out `except`. */
function nearestTeamMateTo(
  world: World,
  except: Player | null,
  team: TeamId,
  x: number,
  y: number,
): Player | null {
  let nearest: Player | null = null;
  let nearestDistance = Infinity;
  for (const mate of world.players) {
    if (mate === except || mate.team !== team || !mate.slot) continue;
    const distance = Math.hypot(mate.pos.x - x, mate.pos.y - y);
    if (distance < nearestDistance) {
      nearest = mate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * The nearest team-mate within passing distance who has room around them
 * and nobody standing in the way. Unlike a pass in open play, direction
 * doesn't matter: keeping the ball is the point.
 */
function freeTeamMate(world: World, passer: Player): Player | null {
  let best: Player | null = null;
  let bestDistance: number = AI.maxPassDistance;

  for (const mate of world.players) {
    if (mate === passer || mate.team !== passer.team || !mate.slot) continue;
    const distance = Math.hypot(mate.pos.x - passer.pos.x, mate.pos.y - passer.pos.y);
    if (distance < AI.minSetPieceDistance || distance >= bestDistance) continue;
    if (spaceAround(world, mate) < AI.setPieceSpace || isLaneBlocked(world, passer, mate)) continue;
    best = mate;
    bestDistance = distance;
  }
  return best;
}

/**
 * Plays a ground pass to the best option, if there is one. `minGain` is how
 * much further up the pitch the receiver must be (negative allows a back-pass).
 */
function passToTeamMate(world: World, player: Player, minGain: number): boolean {
  const { ball } = world;
  const mate = choosePassTarget(world, player, minGain);
  if (!mate) return false;

  // Play it in front of a team-mate who is on the move.
  const travelTime = Math.hypot(mate.pos.x - ball.pos.x, mate.pos.y - ball.pos.y) / AI.passPace;
  const offsetX = mate.pos.x + mate.vel.x * travelTime - ball.pos.x;
  const offsetY = mate.pos.y + mate.vel.y * travelTime - ball.pos.y;
  const angle = Math.atan2(offsetY, offsetX);
  const speed = passSpeedToReach(Math.hypot(offsetX, offsetY)) * AI.passFirmness;
  groundKick(ball, player, angle, speed);
  return true;
}

/**
 * Chips a through-ball for a team-mate who is running in behind, if one is
 * in range. It goes over anyone standing in the way.
 */
function throughToRunner(world: World, player: Player): boolean {
  for (const mate of world.players) {
    if (mate.team !== player.team || mate === player || !isRunningForward(world, mate)) continue;

    const runLeft = Math.hypot(mate.goTo.x - mate.pos.x, mate.goTo.y - mate.pos.y);
    if (runLeft < THROUGH.minAhead) continue;
    const furthest = Math.min(runLeft, THROUGH.maxAhead);
    const ahead = bestAhead(world, player, mate, Math.min(runLeft, THROUGH.computerAhead), furthest);

    throughSpot(mate, ahead, scratch);
    const distance = Math.hypot(scratch.x - player.pos.x, scratch.y - player.pos.y);
    if (distance < AI.minPassDistance || distance > THROUGH.maxRange) continue;
    playThroughBall(world, player, mate, ahead);
    return true;
  }
  return false;
}

/** A long ball towards the team-mate furthest up the pitch, or just up the pitch if there is nobody. */
function clearUpField(world: World, player: Player): void {
  const { ball } = world;
  const direction = attackDirection(player.team);

  let target: Player | null = null;
  let furthest: number = AI.minPassDistance;
  for (const mate of world.players) {
    if (mate === player || mate.team !== player.team || !mate.slot) continue;
    const gain = (mate.pos.x - player.pos.x) * direction;
    if (gain > furthest) {
      target = mate;
      furthest = gain;
    }
  }

  let angle = direction === 1 ? 0 : Math.PI;
  let distance: number = AI.clearanceDistance;
  if (target) {
    const offsetX = target.pos.x - ball.pos.x;
    const offsetY = target.pos.y - ball.pos.y;
    angle = Math.atan2(offsetY, offsetX);
    distance = Math.min(Math.hypot(offsetX, offsetY), KICK.maxLobDistance);
  }
  lobKick(ball, player, angle, distance);
}

function isUnderPressure(world: World, player: Player): boolean {
  const direction = attackDirection(player.team);
  for (const other of world.players) {
    if (other.team === player.team) continue;
    // Someone chasing from behind is no reason to stop running.
    if ((other.pos.x - player.pos.x) * direction < -1) continue;
    const distance = Math.hypot(other.pos.x - player.pos.x, other.pos.y - player.pos.y);
    if (distance < AI.pressureRadius) return true;
  }
  return false;
}

/** Is an opponent standing close to the straight line between passer and receiver? */
function isLaneBlocked(world: World, passer: Player, receiver: Player): boolean {
  const laneX = receiver.pos.x - passer.pos.x;
  const laneY = receiver.pos.y - passer.pos.y;
  const lengthSquared = laneX * laneX + laneY * laneY;

  for (const other of world.players) {
    if (other.team === passer.team) continue;
    // How far along the lane (0 = passer, 1 = receiver) the opponent is nearest to it.
    const along = ((other.pos.x - passer.pos.x) * laneX + (other.pos.y - passer.pos.y) * laneY) / lengthSquared;
    if (along <= 0.1 || along >= 1) continue;
    const gapX = other.pos.x - (passer.pos.x + laneX * along);
    const gapY = other.pos.y - (passer.pos.y + laneY * along);
    if (Math.hypot(gapX, gapY) < AI.laneWidth) return true;
  }
  return false;
}

/**
 * Prefers team-mates further up the pitch, at a sensible passing distance,
 * with a clear line to them.
 */
function choosePassTarget(world: World, passer: Player, minGain: number): Player | null {
  const direction = attackDirection(passer.team);
  let best: Player | null = null;
  let bestScore = -Infinity;

  for (const mate of world.players) {
    if (mate === passer || mate.team !== passer.team || !mate.slot) continue;

    const distance = Math.hypot(mate.pos.x - passer.pos.x, mate.pos.y - passer.pos.y);
    if (distance < AI.minPassDistance || distance > AI.maxPassDistance) continue;

    const gain = (mate.pos.x - passer.pos.x) * direction;
    if (gain < minGain) continue;
    if (isLaneBlocked(world, passer, mate)) continue;

    // A little randomness stops the same pass being played every time.
    const score = gain - distance * 0.2 + Math.random() * 8;
    if (score > bestScore) {
      best = mate;
      bestScore = score;
    }
  }

  return best;
}
