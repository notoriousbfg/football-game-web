import { HALF_LENGTH, HALF_WIDTH, PITCH, RESTART } from '../config';
import { clamp, wrapAngle } from '../core/math';
import { takeSetPiece } from './ai';
import { distribute } from './keeper';
import { startReview } from './offside';
import {
  attackDirection,
  isUserTeam,
  otherTeam,
  type Player,
  type Restart,
  type RestartKind,
  type TeamId,
  type World,
} from './types';

/**
 * Everything that stops play and starts it again: the ball going out
 * (throw-in, goal kick, corner) and offside (free kick).
 *
 * A stoppage has two stages:
 *   'deadBall' - a short pause while the decision is shown and players drift
 *                back into shape
 *   'restart'  - the taker stands over the ball until it is played
 *
 * Taking a restart works just like passing in open play: aim with the
 * arrows, hold pass or lob, and the same assistance applies.
 */

const MESSAGES: Record<RestartKind, string> = {
  kickOff: '',
  throwIn: 'THROW-IN',
  goalKick: 'GOAL KICK',
  corner: 'CORNER',
  freeKick: 'OFFSIDE',
};

/** Call each step during open play: stops the game if a rule has been broken. */
export function checkForStoppage(world: World): void {
  const { ball } = world;

  const offender = world.pendingOffside;
  world.pendingOffside = null;
  if (offender) {
    // Wind back to the moment of the pass, and give the free kick where the offender stood then.
    startReview(world, offender);
    stopPlay(world, 'freeKick', otherTeam(offender.team), offender.pos.x, offender.pos.y);
    world.phaseTimer = RESTART.offsideReviewTime;
    return;
  }

  const lastTouch = ball.owner?.team ?? ball.lastKicker?.team ?? 'away';
  const { x, y } = ball.pos;

  if (Math.abs(y) > HALF_WIDTH + RESTART.ballRadius) {
    const spotX = clamp(x, -HALF_LENGTH, HALF_LENGTH);
    stopPlay(world, 'throwIn', otherTeam(lastTouch), spotX, Math.sign(y) * HALF_WIDTH);
    return;
  }

  if (Math.abs(x) > HALF_LENGTH + RESTART.ballRadius) {
    const end = Math.sign(x);
    const side = y >= 0 ? 1 : -1;
    // The home team attacks +x, so it defends the -x end.
    const defenders: TeamId = end === attackDirection('home') ? 'away' : 'home';

    if (lastTouch === defenders) {
      stopPlay(world, 'corner', otherTeam(defenders), end * HALF_LENGTH, side * HALF_WIDTH);
    } else {
      const spotX = end * (HALF_LENGTH - PITCH.goalAreaDepth);
      stopPlay(world, 'goalKick', defenders, spotX, side * RESTART.goalKickOffset);
    }
  }
}

function stopPlay(world: World, kind: RestartKind, team: TeamId, x: number, y: number): void {
  world.phase = 'deadBall';
  world.phaseTimer = RESTART.deadBallTime;
  world.message = MESSAGES[kind];
  world.restart = { kind, team, spot: { x, y }, taker: null, waited: 0 };
  world.charge.kind = null;
  world.passTarget = null;
  world.header = 0;
  world.offsideSuspects.clear();
}

/** The pause is over: put the ball on the spot with someone standing over it. */
export function beginRestart(world: World): void {
  const { ball, restart } = world;
  if (!restart) return;
  const { spot } = restart;

  world.review = null;
  const taker = chooseTaker(world, restart.kind, restart.team, spot.x, spot.y);
  restart.taker = taker;
  restart.waited = 0;

  taker.pos.x = spot.x;
  taker.pos.y = spot.y;
  taker.vel.x = 0;
  taker.vel.y = 0;
  taker.action = 'none';
  taker.stunTimer = 0;
  // Face the penalty spot for a corner, otherwise up-field and slightly infield.
  const direction = attackDirection(taker.team);
  const lookX = restart.kind === 'corner' ? spot.x - direction * PITCH.penaltySpotDistance : spot.x + direction * 20;
  const lookY = restart.kind === 'corner' ? 0 : spot.y * 0.5;
  taker.facing = Math.atan2(lookY - spot.y, lookX - spot.x);

  ball.owner = taker;
  ball.ownedFor = 0;
  ball.heldStillFor = 0;
  ball.lastKicker = null;
  ball.pickupLock = 0;
  ball.pos.x = spot.x;
  ball.pos.y = spot.y;
  ball.pos.z = 0;
  ball.vel.x = ball.vel.y = ball.vel.z = 0;

  if (isUserTeam(taker)) world.controlled = taker;
  world.phase = 'restart';
  world.message = '';
}

/**
 * Limits where the taker of a set piece may aim. A corner has to go into
 * the pitch, so its aim is kept within an arc around the diagonal pointing
 * in from the corner flag. Everything else can go anywhere.
 */
export function limitAim(restart: Restart | null, angle: number): number {
  if (restart?.kind !== 'corner') return angle;
  const { spot } = restart;
  const intoPitch = Math.atan2(-Math.sign(spot.y), -Math.sign(spot.x));
  return intoPitch + clamp(wrapAngle(angle - intoPitch), -RESTART.cornerAimArc, RESTART.cornerAimArc);
}

/** Call each step while a restart is waiting to be taken. */
export function updateRestart(world: World, dt: number): void {
  const { ball, restart } = world;
  if (!restart?.taker) return;
  const { taker } = restart;

  if (ball.owner === taker) {
    restart.waited += dt;
    keepOpponentsBack(world, restart.team, restart.spot.x, restart.spot.y);

    if (taker !== world.controlled && restart.waited >= RESTART.computerDelay) {
      if (taker.role === 'keeper') distribute(world, taker);
      else takeSetPiece(world, taker);
    }
  }

  if (ball.owner !== taker) {
    // It has been played: the game is live again.
    ball.fromRestart = restart.kind;
    world.restart = null;
    world.phase = 'play';
  }
}

/** Goal kicks are the keeper's. Anything else goes to the nearest outfield player. */
function chooseTaker(world: World, kind: RestartKind, team: TeamId, x: number, y: number): Player {
  let best: Player | null = null;
  let bestDistance = Infinity;

  for (const player of world.players) {
    if (player.team !== team) continue;
    if ((player.role === 'keeper') !== (kind === 'goalKick')) continue;
    const distance = Math.hypot(player.pos.x - x, player.pos.y - y);
    if (distance < bestDistance) {
      best = player;
      bestDistance = distance;
    }
  }

  return best!;
}

/** The other team must give the taker room. */
function keepOpponentsBack(world: World, takingTeam: TeamId, x: number, y: number): void {
  for (const player of world.players) {
    if (player.team === takingTeam) continue;
    const offsetX = player.pos.x - x;
    const offsetY = player.pos.y - y;
    const distance = Math.hypot(offsetX, offsetY);
    if (distance >= RESTART.clearDistance) continue;

    // Straight out from the spot, or towards the middle of the pitch if standing right on it.
    const scale = distance > 1e-6 ? RESTART.clearDistance / distance : 0;
    player.pos.x = x + (scale ? offsetX * scale : -Math.sign(x) * RESTART.clearDistance);
    player.pos.y = y + (scale ? offsetY * scale : 0);
  }
}
