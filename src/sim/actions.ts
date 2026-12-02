import { BALL, CONTROL, HALF_LENGTH, HALF_WIDTH, KICK, RESTART, TACKLE } from '../config';
import type { Intent } from '../core/input';
import { angleBetween, clamp, lerp, type Vec2 } from '../core/math';
import {
  drivenKick,
  groundKick,
  lobKick,
  passSpeedToReach,
  shotAccuracyOf,
  shotAtGoal,
} from './kicks';
import { limitAim } from './restarts';
import { startSlideTackle, startStandingTackle } from './tackle';
import {
  attackDirection,
  inOwnPenaltyArea,
  isUserTeam,
  otherTeam,
  type Ball,
  type Charge,
  type KickKind,
  type Player,
  type World,
} from './types';

/**
 * Turns the buttons into actions. With the ball: pass, lob, shoot.
 * Without it: tackle, slide, switch player.
 *
 * Kicks are charged: holding the button builds power, letting go (or
 * reaching full power) kicks. Kicks are also assisted: if a team-mate is
 * close to the line you are aiming along, the kick locks on to them.
 * Otherwise the ball goes exactly where you aimed, at the power you chose.
 *
 * Throw-ins, corners, goal kicks and free kicks are taken the same way.
 */
export function handleActions(world: World, intent: Intent, dt: number): void {
  const player = world.controlled;
  const { ball, charge } = world;

  if (!intent.pass && !intent.lob && !intent.shoot) charge.armed = true;

  if (ball.owner !== player) {
    charge.kind = null;
    world.passTarget = null;
    // The keeper is only yours while holding the ball. Once it has gone, control
    // passes to an outfield player and the computer minds the goal.
    if (player.role === 'keeper') switchToBestPlaced(world);
    if (intent.switchPlayer) switchPlayer(world);
    else if (world.phase === 'play') handleTackleButtons(world, world.controlled, intent);
    // The kick buttons double as tackle buttons, so don't let a held press turn into a kick.
    if (world.controlled.action !== 'none') charge.armed = false;
    return;
  }

  // A throw is much weaker than a kick. Throws and corners can't be shots.
  const { restart } = world;
  const throwing = restart?.kind === 'throwIn';
  const canShoot = !throwing && restart?.kind !== 'corner';
  const ready = !restart || restart.waited >= RESTART.minWait;

  if (charge.kind) {
    charge.time += dt;
  } else if (charge.armed && ready) {
    const pressed: KickKind | null = intent.pass
      ? 'pass'
      : intent.lob
        ? 'lob'
        : intent.shoot && canShoot
          ? 'shoot'
          : null;
    if (pressed) {
      charge.kind = pressed;
      charge.time = 0;
      charge.armed = false;
    }
  }

  const aim = limitAim(restart, aimAngle(player, intent.move));
  const power = chargePower(charge) * (throwing ? RESTART.throwPower : 1);

  // Worked out every step, not just when kicking, so the renderer can show the target.
  if (charge.kind === 'shoot') world.passTarget = null;
  else if (charge.kind === 'lob') world.passTarget = findLobReceiver(world, player, aim, lobDistance(power));
  else world.passTarget = findReceiver(world, player, aim, null);

  const released = charge.kind !== null && !intent[charge.kind];
  if (charge.kind && (released || charge.time >= KICK.fullChargeTime)) {
    if (charge.kind === 'pass') groundPass(world, player, aim, power);
    else if (charge.kind === 'lob') lobPass(world, player, aim, power);
    else shoot(world, player, aim, intent.move, power);
    charge.kind = null;
  }
}

/**
 * Without the ball, shoot is the tackle button and shoot + lob is a slide.
 * Fingers rarely land on two keys in the same instant, so pressing lob just
 * after shoot upgrades the standing tackle to a slide.
 *
 * A standing tackle needs an opponent on the ball. Otherwise the same key
 * press is left alone, because it may be calling for a header.
 */
function handleTackleButtons(world: World, player: Player, intent: Intent): void {
  if (player.stunTimer > 0) return;
  const { owner } = world.ball;
  const opponentHasBall = owner !== null && owner.team !== player.team;

  if (player.action === 'none' && intent.tackle) {
    if (intent.lob) startSlideTackle(player, intent.move);
    else if (opponentHasBall) startStandingTackle(player);
  } else if (player.action === 'standingTackle' && player.actionTime < TACKLE.chordWindow && intent.lob) {
    startSlideTackle(player, intent.move);
  }
}

/** How far the current kick is wound up, 0..1. */
export function chargePower(charge: Charge): number {
  return charge.kind ? clamp(charge.time / KICK.fullChargeTime, 0, 1) : 0;
}

/** Kicks aim where the arrows point, or where the player is facing if none are held. */
function aimAngle(kicker: Player, move: Vec2): number {
  const aiming = move.x !== 0 || move.y !== 0;
  return aiming ? Math.atan2(move.y, move.x) : kicker.facing;
}

function lobDistance(power: number): number {
  return lerp(KICK.minLobDistance, KICK.maxLobDistance, power);
}

/**
 * The team-mate a kick aimed along `aim` should lock on to, or null if
 * nobody is close enough to that line.
 *
 * For a ground pass (`lobbedDistance` null) the nearest well-aligned player
 * wins, because the ball would reach them first anyway. For a lob, the
 * player must also be about as far away as the lob is charged to travel.
 */
export function findReceiver(
  world: World,
  kicker: Player,
  aim: number,
  lobbedDistance: number | null,
): Player | null {
  let best: Player | null = null;
  let bestScore = Infinity;

  for (const mate of world.players) {
    if (mate === kicker || mate.team !== kicker.team) continue;

    const offsetX = mate.pos.x - kicker.pos.x;
    const offsetY = mate.pos.y - kicker.pos.y;
    const distance = Math.hypot(offsetX, offsetY);
    if (distance < KICK.minPassDistance) continue;

    const offLine = angleBetween(Math.atan2(offsetY, offsetX), aim);
    if (offLine > KICK.assistCone) continue;

    let score = distance * (1 + KICK.assistAnglePenalty * offLine);
    if (lobbedDistance !== null) {
      const miss = Math.abs(distance - lobbedDistance);
      if (miss > lobbedDistance * KICK.lobTolerance) continue;
      score = miss + distance * KICK.assistAnglePenalty * offLine;
    }

    if (score < bestScore) {
      best = mate;
      bestScore = score;
    }
  }

  return best;
}

/** A lob from near the opposition goal line is a cross; anywhere else it is an ordinary lobbed pass. */
function findLobReceiver(world: World, kicker: Player, aim: number, distance: number): Player | null {
  return findCrossReceiver(world, kicker, aim, distance) ?? findReceiver(world, kicker, aim, distance);
}

/** Is a lob from here, aimed this way, a cross? Yes near the opposition goal line, unless aimed back up the pitch. */
function isCross(kicker: Player, aim: number): boolean {
  const direction = attackDirection(kicker.team);
  const fromGoalLine = HALF_LENGTH - kicker.pos.x * direction;
  const aimingBackwards = Math.cos(aim) * direction < -0.5;
  return fromGoalLine <= KICK.crossZone && !aimingBackwards;
}

/**
 * Pulls the spot a cross is aimed at back into the goalmouth: no closer to
 * the goal line than a header could be won, and no further across than the
 * far post. Without this a long hold sends the ball out of play.
 */
function keepCrossInPlay(kicker: Player, spot: Vec2): void {
  const direction = attackDirection(kicker.team);
  const nearestToGoalLine = HALF_LENGTH - KICK.crossFromGoalLine;
  if (spot.x * direction > nearestToGoalLine) spot.x = nearestToGoalLine * direction;

  // "Across" means away from the wing the cross is coming from.
  const wing = Math.sign(kicker.pos.y);
  if (spot.y * wing < -KICK.crossFarPost) spot.y = -KICK.crossFarPost * wing;
}

/**
 * In the final quarter of the pitch a lob is assumed to be a cross, so it
 * looks for a team-mate in the penalty area whichever way the kicker is
 * facing. The length of the hold picks between them: short for the nearest,
 * long for one at the far post. Aiming back up the pitch turns this off.
 */
function findCrossReceiver(world: World, kicker: Player, aim: number, distance: number): Player | null {
  if (!isCross(kicker, aim)) return null;

  let best: Player | null = null;
  let bestMiss = Infinity;
  for (const mate of world.players) {
    if (mate === kicker || mate.team !== kicker.team) continue;
    if (!inOwnPenaltyArea(otherTeam(kicker.team), mate.pos.x, mate.pos.y)) continue;

    const away = Math.hypot(mate.pos.x - kicker.pos.x, mate.pos.y - kicker.pos.y);
    if (away < KICK.minPassDistance) continue;

    const miss = Math.abs(away - distance);
    if (miss < bestMiss) {
      best = mate;
      bestMiss = miss;
    }
  }
  return best;
}

const lead = { x: 0, y: 0 };

/**
 * Team-mates are usually on the move, so assisted passes are aimed at where
 * the receiver is heading. The answer is written into `lead`.
 */
function leadPoint(world: World, receiver: Player, ballSpeed: number): void {
  const { ball } = world;
  const distance = Math.hypot(receiver.pos.x - ball.pos.x, receiver.pos.y - ball.pos.y);
  const travelTime = (distance / ballSpeed) * KICK.leadFactor;
  lead.x = receiver.pos.x + receiver.vel.x * travelTime;
  lead.y = receiver.pos.y + receiver.vel.y * travelTime;
}

function groundPass(world: World, kicker: Player, aim: number, power: number): void {
  const { ball } = world;
  let angle = aim;
  let speed = lerp(KICK.minPassSpeed, KICK.maxPassSpeed, power);

  const receiver = findReceiver(world, kicker, aim, null);
  if (receiver) {
    leadPoint(world, receiver, speed);
    const offsetX = lead.x - ball.pos.x;
    const offsetY = lead.y - ball.pos.y;
    angle = Math.atan2(offsetY, offsetX);
    // A slightly under-hit pass is topped up to arrive. A badly under-hit one falls short.
    const needed = passSpeedToReach(Math.hypot(offsetX, offsetY));
    if (needed <= speed * KICK.passAssist) speed = Math.max(speed, needed);
  }

  groundKick(ball, kicker, angle, speed);
}

function lobPass(world: World, kicker: Player, aim: number, power: number): void {
  const { ball } = world;
  let angle = aim;
  let distance = lobDistance(power);

  const crossTo = findCrossReceiver(world, kicker, aim, distance);
  const receiver = crossTo ?? findReceiver(world, kicker, aim, distance);
  const crossing = isCross(kicker, aim);
  if (receiver) {
    leadPoint(world, receiver, KICK.lobCruiseSpeed);
  } else {
    // Nobody to aim at: it goes where it was pointed, as far as it was charged.
    lead.x = ball.pos.x + Math.cos(aim) * distance;
    lead.y = ball.pos.y + Math.sin(aim) * distance;
  }
  if (crossing) keepCrossInPlay(kicker, lead);
  if (receiver || crossing) {
    const offsetX = lead.x - ball.pos.x;
    const offsetY = lead.y - ball.pos.y;
    angle = Math.atan2(offsetY, offsetX);
    distance = Math.hypot(offsetX, offsetY);
  }
  if (crossTo) {
    // An ordinary lob drops at the receiver's feet. A cross is hit a little
    // further so that it is still at head height when it gets to them.
    const beyond = KICK.crossArrivalHeight / Math.tan(KICK.lobAngle);
    distance = (distance + beyond) / KICK.lobShortfall;
  }

  lobKick(ball, kicker, angle, distance, crossing);
}

/**
 * Power sets pace, at the cost of accuracy. If you are aiming roughly at the goal the
 * shot is steered on target: up/down chooses a corner, and with neither held
 * the player places it to one side of the keeper. Otherwise it goes where
 * you aimed.
 */
function shoot(world: World, kicker: Player, aim: number, move: Vec2, power: number): void {
  const { ball } = world;
  const goalX = attackDirection(kicker.team) * HALF_LENGTH;
  const towardsGoal = Math.atan2(-ball.pos.y, goalX - ball.pos.x);

  if (angleBetween(aim, towardsGoal) <= KICK.shotAssistCone) {
    const targetY = move.y !== 0 ? Math.sign(move.y) * KICK.shotCornerOffset : placedShotTarget(world, kicker, power);
    shotAtGoal(ball, kicker, goalX, targetY, power);
  } else {
    drivenKick(ball, kicker, aim, power);
  }
}

/**
 * Where across the goal a shot goes when no corner was chosen: the side the
 * keeper has left more open, as near the corner as the shooter is good enough
 * (and fresh enough, and hitting it gently enough) to place it.
 */
function placedShotTarget(world: World, kicker: Player, power: number): number {
  const keeper = world.players.find((player) => player.team !== kicker.team && player.role === 'keeper');
  const keeperY = keeper ? keeper.pos.y : 0;
  // With the keeper dead centre, shoot across them: towards the side further from the shooter.
  const side = keeperY !== 0 ? -Math.sign(keeperY) : kicker.pos.y > 0 ? -1 : 1;

  const [worst, best] = KICK.shotPlacement;
  return side * KICK.shotCornerOffset * lerp(worst, best, shotAccuracyOf(kicker, power) / 100);
}

const landing = { x: 0, y: 0 };

/**
 * Where to be to get the ball: for a ball in the air, the spot where it
 * will come down; otherwise where it will be in a moment, at the speed it
 * (or whoever has it) is moving. Written into `landing`.
 */
function whereBallCanBeMet(ball: Ball): void {
  const { pos, owner } = ball;
  const inTheAir = !owner && (pos.z > 0 || ball.vel.z > 0);
  const velocity = owner ? owner.vel : ball.vel;

  // In the air: time until it hits the ground, from the projectile equation.
  const time = inTheAir
    ? (ball.vel.z + Math.sqrt(ball.vel.z * ball.vel.z + 2 * BALL.gravity * pos.z)) / BALL.gravity
    : CONTROL.switchLookAhead;
  landing.x = clamp(pos.x + velocity.x * time, -HALF_LENGTH, HALF_LENGTH);
  landing.y = clamp(pos.y + velocity.y * time, -HALF_WIDTH, HALF_WIDTH);
}

/**
 * Your outfield players in order of how well placed they are to get to the
 * ball: closest first to where it is heading, or to where it will land.
 * When the other team has it, players they have already gone past count as
 * further away, so defenders who can still get in the way come first.
 */
function bestPlaced(world: World): Player[] {
  whereBallCanBeMet(world.ball);
  const owner = world.ball.owner;
  const opponentHasBall = owner !== null && !isUserTeam(owner);

  const score = (mate: Player) => {
    const distance = Math.hypot(mate.pos.x - landing.x, mate.pos.y - landing.y);
    const beaten = (mate.pos.x - world.ball.pos.x) * attackDirection(mate.team) > 0;
    return opponentHasBall && beaten ? distance + CONTROL.switchBeatenPenalty : distance;
  };

  return world.players
    .filter((mate) => isUserTeam(mate) && mate.role !== 'keeper')
    .sort((a, b) => score(a) - score(b));
}

/**
 * Space steps through the few best-placed players, starting from the best.
 * If you already have one of them you get the next, and after the last it
 * goes back to the first. Only available while you don't have the ball.
 */
function switchPlayer(world: World): void {
  const choices = bestPlaced(world).slice(0, CONTROL.switchChoices);
  const place = choices.indexOf(world.controlled);
  world.controlled = choices[(place + 1) % choices.length];
}

/** Hands control to the best-placed outfield player: used when the keeper has let go of the ball. */
function switchToBestPlaced(world: World): void {
  world.controlled = bestPlaced(world)[0];
}
