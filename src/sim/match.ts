import { FITNESS, HALF_LENGTH, HALF_WIDTH, KEEPER, MATCH, PITCH } from '../config';
import { clamp, damp, lerp } from '../core/math';
import { offsideLine } from './offside';
import { nearestTeamMateBehind } from './player';
import { markGoal, resetRecording, startReplay } from './replay';
import { beginRestart, checkForStoppage } from './restarts';
import {
  attackDirection,
  isUserTeam,
  otherTeam,
  TEAM_IDS,
  type Ball,
  type Player,
  type TeamId,
  type World,
} from './types';

/** Match rules: the clock and the two halves, spotting goals, running stoppages, and kicking off. */
export function updateMatch(world: World, ballXBefore: number, dt: number): void {
  const { ball } = world;

  if (world.phase === 'fullTime') return;
  if (world.phase === 'halfTime') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) startSecondHalf(world);
    return;
  }

  // The clock starts with the first kick of the half and then never stops.
  const waitingForFirstKick = world.clock === 0 && world.restart?.kind === 'kickOff';
  // It also waits while an offside replay is being shown.
  if (!waitingForFirstKick && !world.review) world.clock += dt;
  // When the half is up the whistle goes, unless a team is in the middle of
  // an attack: then the referee lets it finish, for a little while at least.
  const timeUp = world.clock >= MATCH.halfLength;
  const waitedLongEnough = world.clock >= MATCH.halfLength + MATCH.longestAddedTime;
  // A goal just scored is celebrated and replayed first; the whistle goes in place of the kick-off.
  const celebrating = world.phase === 'goal';
  if (timeUp && !celebrating && (waitedLongEnough || !isAttackOn(world))) {
    endHalf(world);
    return;
  }

  if (world.phase === 'goal') {
    holdBallInNet(ball, dt);
    world.phaseTimer -= dt;
    // After the celebration, the goal is shown again before the kick-off.
    if (world.phaseTimer <= 0) startReplay(world);
    return;
  }

  if (world.phase === 'deadBall') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) beginRestart(world);
    return;
  }
  if (world.phase === 'restart') return;

  // A goal is the ball crossing a goal line, between the posts and under the bar.
  const crossedLine = Math.abs(ballXBefore) <= HALF_LENGTH && Math.abs(ball.pos.x) > HALF_LENGTH;
  const insideFrame =
    Math.abs(ball.pos.y) < PITCH.goalWidth / 2 && ball.pos.z < PITCH.goalHeight;

  // Carrying it over the line counts too, though not for a keeper stepping back with it.
  const carriedByKeeper = ball.owner?.role === 'keeper';

  if (crossedLine && insideFrame && !carriedByKeeper) {
    const team: TeamId = ball.pos.x > 0 ? 'home' : 'away';
    recordGoal(world, team);
    markGoal(world);
    ball.owner = null;
    world.score[team] += 1;
    world.kickOffTeam = otherTeam(team);
    world.phase = 'goal';
    world.phaseTimer = MATCH.goalCelebrationTime;
    world.message = 'GOAL!';
  } else {
    checkForStoppage(world);
  }
}

/**
 * Adds a goal to the list of scorers. It goes to the last player who had the
 * ball or struck it. If that was a defender, or nobody, it is an own goal by
 * whoever touched it last.
 */
function recordGoal(world: World, team: TeamId): void {
  const { ball } = world;
  const striker = ball.owner ?? ball.lastStriker;
  const ownGoal = striker?.team !== team;
  const credited = ownGoal ? (ball.lastKicker ?? striker) : striker;

  // Each half stands for 45 minutes of a real match.
  const minute = Math.ceil((world.half - 1 + world.clock / MATCH.halfLength) * 45);
  world.goals.push({ team, scorer: credited?.name ?? '', minute: Math.max(1, minute), ownGoal });
}

/** After a goal the net catches the ball rather than letting it fly through. */
function holdBallInNet(ball: Ball, dt: number): void {
  const side = Math.sign(ball.pos.x);
  const margin = 0.2;
  const back = HALF_LENGTH + PITCH.goalDepth - margin;
  const post = PITCH.goalWidth / 2 - margin;

  if (Math.abs(ball.pos.x) > back) {
    ball.pos.x = side * back;
    ball.vel.x = 0;
  }
  if (Math.abs(ball.pos.y) > post) {
    ball.pos.y = clamp(ball.pos.y, -post, post);
    ball.vel.y = 0;
  }
  ball.vel.x = damp(ball.vel.x, 0, 6, dt);
  ball.vel.y = damp(ball.vel.y, 0, 6, dt);
}

/**
 * Is either team attacking right now? That is: the ball is in play, in the
 * end of the pitch a team is attacking, and that team has it (or was the
 * last to kick it, so a shot or a cross on its way counts). The attack is
 * over when the ball goes out, comes back up the pitch, or the other team
 * or their keeper gets hold of it.
 */
function isAttackOn(world: World): boolean {
  if (world.phase !== 'play') return false;
  for (const team of TEAM_IDS) {
    const fromTheirGoalLine = HALF_LENGTH - world.ball.pos.x * attackDirection(team);
    if (world.teams[team].hasBall && fromTheirGoalLine < MATCH.attackZone) return true;
  }
  return false;
}

/** Own-half positions for kick-off, as distances from the team's own goal line. */
const KICK_OFF = { backLine: 14, frontLine: 46, width: 0.8 } as const;

function endHalf(world: World): void {
  world.clock = MATCH.halfLength;
  world.phase = world.half === 1 ? 'halfTime' : 'fullTime';
  world.phaseTimer = MATCH.halfTimePause;
  world.message = world.half === 1 ? 'HALF TIME' : 'FULL TIME';
  world.restart = null;
  world.review = null;
  world.charge.kind = null;
  world.passTarget = null;
}

/** Everyone gets a breather, and the team that didn't start the match kicks off. */
function startSecondHalf(world: World): void {
  world.half = 2;
  world.clock = 0;
  world.kickOffTeam = otherTeam(FIRST_KICK_OFF);
  for (const player of world.players) {
    player.fitness = Math.min(1, player.fitness + FITNESS.halfTimeRecovery);
    player.energy = 1;
    player.exhausted = false;
  }
  setUpKickOff(world);
}

/** The team that kicks off the match. The other one kicks off the second half. */
export const FIRST_KICK_OFF: TeamId = 'home';

/** Puts everyone back in their own half with the ball on the centre spot. */
export function setUpKickOff(world: World): void {
  resetRecording(world);
  let taker: Player | null = null;

  for (const player of world.players) {
    const direction = attackDirection(player.team);
    const { slot } = player;

    const fromOwnGoal = slot
      ? lerp(KICK_OFF.backLine, KICK_OFF.frontLine, slot.depth)
      : KEEPER.lineOffset;
    player.pos.x = (fromOwnGoal - HALF_LENGTH) * direction;
    player.pos.y = slot ? slot.side * HALF_WIDTH * KICK_OFF.width : 0;
    player.vel.x = 0;
    player.vel.y = 0;
    player.facing = direction === 1 ? 0 : Math.PI;
    player.kickTimer = 0;
    player.action = 'none';
    player.stunTimer = 0;
    player.tackleCooldown = 0;
    player.skillCooldown = 0;

    // The most advanced, most central player of the kicking team takes it.
    if (slot && player.team === world.kickOffTeam) {
      const current = taker?.slot;
      if (!current || slot.depth - Math.abs(slot.side) > current.depth - Math.abs(current.side)) {
        taker = player;
      }
    }
  }

  const { ball } = world;
  ball.pos.x = ball.pos.y = ball.pos.z = 0;
  ball.vel.x = ball.vel.y = ball.vel.z = 0;
  ball.owner = null;
  ball.ownedFor = 0;
  ball.heldStillFor = 0;
  ball.lastKicker = null;
  ball.pickupLock = 0;
  ball.looseFor = 0;
  ball.justKicked = false;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
  ball.fromRestart = null;

  // The taker stands on the centre spot with the ball, turned to face the
  // team-mate behind them. From here it is a set piece like any other: it
  // waits until the taker passes, and everyone else stays in their own half.
  if (taker) {
    taker.pos.x = 0;
    taker.pos.y = 0;
    const support = nearestTeamMateBehind(world, taker);
    if (support) taker.facing = Math.atan2(support.pos.y, support.pos.x);
    ball.owner = taker;
    if (isUserTeam(taker)) world.controlled = taker;
  }

  world.charge.kind = null;
  world.passTarget = null;
  world.offsideSuspects.clear();
  world.pendingOffside = null;
  world.review = null;
  world.restart = { kind: 'kickOff', team: world.kickOffTeam, spot: { x: 0, y: 0 }, taker, waited: 0 };
  world.message = '';
  world.phase = 'restart';
  world.phaseTimer = 0;
}

/** Keeps each team's view of the game up to date: who has the ball, and where offside begins. */
export function updatePossession(world: World, dt: number): void {
  const { ball } = world;
  const inPossession = ball.owner?.team ?? ball.lastKicker?.team ?? null;

  for (const team of TEAM_IDS) {
    const state = world.teams[team];
    const hasBall = inPossession === team;
    state.sinceLostBall = state.hasBall && !hasBall ? 0 : state.sinceLostBall + dt;
    state.tackleCooldown = Math.max(0, state.tackleCooldown - dt);
    state.hasBall = hasBall;
    state.offsideLine = offsideLine(world, team);
  }
}
