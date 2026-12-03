import { HALF_LENGTH, HALF_WIDTH, THROUGH } from '../config';
import { clamp, type Vec2 } from '../core/math';
import { lobKick } from './kicks';
import { attackDirection, type Player, type World } from './types';

/**
 * A through-ball: a chip over the defence into the space ahead of a
 * team-mate for them to run on to, instead of a pass to their feet. Both the player at the
 * keyboard (actions.ts) and the computer (ai.ts) play them through here.
 */

const spot = { x: 0, y: 0 };

/**
 * The space a through-ball is aimed at: `ahead` metres beyond the receiver,
 * along the run they are making, or straight up the pitch if they aren't
 * making one. Kept inside the pitch. Written into `out`.
 */
export function throughSpot(receiver: Player, ahead: number, out: Vec2): void {
  const direction = attackDirection(receiver.team);
  let alongX = direction;
  let alongY = 0;

  const runX = receiver.goTo.x - receiver.pos.x;
  const runY = receiver.goTo.y - receiver.pos.y;
  const runningForward = receiver.job === 'run' && runX * direction > THROUGH.runMinGain;
  if (runningForward) {
    const length = Math.hypot(runX, runY);
    alongX = runX / length;
    alongY = runY / length;
  }

  const limitX = HALF_LENGTH - THROUGH.edgeMargin;
  const limitY = HALF_WIDTH - THROUGH.edgeMargin;
  out.x = clamp(receiver.pos.x + alongX * ahead, -limitX, limitX);
  out.y = clamp(receiver.pos.y + alongY * ahead, -limitY, limitY);
}

/**
 * Chips the ball to land `ahead` metres in front of `receiver` and sends
 * them sprinting after it. How close it comes to that is down to the
 * passer's dice, like any lob.
 */
export function playThroughBall(world: World, kicker: Player, receiver: Player, ahead: number): void {
  const { ball } = world;
  throughSpot(receiver, ahead, spot);

  const offsetX = spot.x - ball.pos.x;
  const offsetY = spot.y - ball.pos.y;
  lobKick(ball, kicker, Math.atan2(offsetY, offsetX), Math.hypot(offsetX, offsetY));
  ball.runOnto = receiver;
}
