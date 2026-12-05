import { BALL } from '../config';
import type { Vec2 } from '../core/math';
import { flyBall } from './ball';
import type { Ball, Player } from './types';

/**
 * Looking ahead: where will a loose ball be over the next few seconds, and
 * who can get to it first? This is what lets players cut out a pass rather
 * than chase behind it.
 *
 * The forecast is made once per step by running the real ball physics on a
 * copy of the ball, then shared by every player who needs it.
 */

const STEP = 0.1;
const SAMPLES = 30;

const pathX = new Float32Array(SAMPLES);
const pathY = new Float32Array(SAMPLES);
const pathZ = new Float32Array(SAMPLES);

const copy: Ball = {
  pos: { x: 0, y: 0, z: 0 },
  vel: { x: 0, y: 0, z: 0 },
  owner: null,
  ownedFor: 0,
  heldStillFor: 0,
  lastKicker: null,
  lastStriker: null,
  pickupLock: 0,
  runOnto: null,
  looseFor: 0,
  justKicked: false,
  isShot: false,
  spin: 0,
  backspin: false,
  fromRestart: null,
};

export function forecastBall(ball: Ball): void {
  copy.pos.x = ball.pos.x;
  copy.pos.y = ball.pos.y;
  copy.pos.z = ball.pos.z;
  copy.vel.x = ball.vel.x;
  copy.vel.y = ball.vel.y;
  copy.vel.z = ball.vel.z;
  copy.spin = ball.spin;
  copy.backspin = ball.backspin;

  for (let i = 0; i < SAMPLES; i++) {
    flyBall(copy, STEP);
    pathX[i] = copy.pos.x;
    pathY[i] = copy.pos.y;
    pathZ[i] = copy.pos.z;
  }
}

/**
 * Seconds until `player`, running at `speed`, could meet the ball, with the
 * meeting point written into `out`.
 *
 * A player who anticipates heads for the earliest point on the ball's path
 * they can reach in time. One who doesn't just runs at where the ball is now.
 */
export function timeToReachBall(
  ball: Ball,
  player: Player,
  speed: number,
  anticipates: boolean,
  out: Vec2,
): number {
  if (!anticipates) {
    out.x = ball.pos.x;
    out.y = ball.pos.y;
    return Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y) / speed;
  }

  for (let i = 0; i < SAMPLES; i++) {
    if (pathZ[i] > BALL.controlHeight) continue;
    const time = (i + 1) * STEP;
    const distance = Math.hypot(pathX[i] - player.pos.x, pathY[i] - player.pos.y);
    if (distance <= speed * time + BALL.controlRadius / 2) {
      out.x = pathX[i];
      out.y = pathY[i];
      return time;
    }
  }

  // Can't catch it within the forecast: head for where it will end up.
  const last = SAMPLES - 1;
  out.x = pathX[last];
  out.y = pathY[last];
  const distance = Math.hypot(pathX[last] - player.pos.x, pathY[last] - player.pos.y);
  return SAMPLES * STEP + distance / speed;
}
