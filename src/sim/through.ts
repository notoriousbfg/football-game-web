import { BALL, HALF_LENGTH, HALF_WIDTH, KEEPER, KICK, THROUGH } from '../config';
import { sprintSpeedOf } from './attributes';
import { clamp, type Vec2 } from '../core/math';
import { lobKick } from './kicks';
import { attackDirection, type Player, type World } from './types';

/**
 * A through-ball: a chip over the defence into the space ahead of a
 * team-mate for them to run on to, instead of a pass to their feet. Both the player at the
 * keyboard (actions.ts) and the computer (ai.ts) play them through here.
 *
 * Three things make it work. It is aimed at space the receiver can reach
 * before any defender (bestAhead). It is hit with backspin, so it checks
 * where it lands instead of running on. And the defending team is caught
 * out for a moment before chasing it (see ai.ts).
 */

const spot = { x: 0, y: 0 };

/**
 * How far ahead of `receiver` to put a through-ball. `wanted` is how far the
 * passer would like (from how long the button was held), but a ball into
 * space is only any use if the receiver gets to it first. So every distance
 * from the shortest to `furthest` is tried, a metre at a time, working out
 * for each who would win the race to where it lands:
 *
 *  - the receiver, sprinting from where they are now;
 *  - each opponent, who is caught out for a moment before setting off;
 *  - and the ball itself, since nobody can play it until it comes down.
 *
 * Of the distances the receiver wins comfortably, the one nearest to
 * `wanted` is chosen. If there are none, it is the one they lose by least.
 */
export function bestAhead(
  world: World,
  kicker: Player,
  receiver: Player,
  wanted: number,
  furthest: number = THROUGH.maxAhead,
): number {
  let best = Math.min(wanted, furthest);
  let bestScore = -Infinity;
  for (let ahead = THROUGH.minAhead; ahead <= furthest; ahead++) {
    const margin = headStart(world, kicker, receiver, ahead);
    // Comfortable ones all score above zero, nearest to what was wanted best. The rest score below.
    const score = margin >= THROUGH.safeMargin ? 1000 - Math.abs(ahead - wanted) : margin;
    if (score > bestScore) {
      best = ahead;
      bestScore = score;
    }
  }
  return best;
}

/**
 * How many seconds the receiver would have a through-ball to themselves if
 * it were put `ahead` metres in front of them: the time between when they
 * could first play it and when the first opponent could. Negative if an
 * opponent gets there first.
 */
export function headStart(world: World, kicker: Player, receiver: Player, ahead: number): number {
  const { ball } = world;
  throughSpot(receiver, ahead, spot);

  // Seconds the ball is in the air, from the projectile equations (see lobKick).
  const carry = Math.hypot(spot.x - ball.pos.x, spot.y - ball.pos.y) * KICK.lobShortfall;
  const flight = Math.sqrt((2 * carry * Math.tan(THROUGH.loft)) / BALL.gravity);

  const receiverTime = Math.hypot(spot.x - receiver.pos.x, spot.y - receiver.pos.y) / sprintSpeedOf(receiver, false);
  let opponentTime = Infinity;
  for (const opponent of world.players) {
    if (opponent.team === kicker.team) continue;
    const speed = opponent.role === 'keeper' ? KEEPER.sweepSpeed : sprintSpeedOf(opponent, false);
    const time = Math.hypot(spot.x - opponent.pos.x, spot.y - opponent.pos.y) / speed + THROUGH.caughtOut;
    opponentTime = Math.min(opponentTime, time);
  }
  // The receiver can't play it until it comes down. An opponent who is
  // already waiting there when it does will win it.
  return opponentTime - Math.max(receiverTime, flight);
}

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
 * Chips the ball, with backspin, to land `ahead` metres in front of
 * `receiver` and sends them sprinting after it. How close it comes to that is down to the
 * passer's dice, like any lob.
 */
export function playThroughBall(world: World, kicker: Player, receiver: Player, ahead: number): void {
  const { ball } = world;
  throughSpot(receiver, ahead, spot);

  const offsetX = spot.x - ball.pos.x;
  const offsetY = spot.y - ball.pos.y;
  lobKick(ball, kicker, Math.atan2(offsetY, offsetX), Math.hypot(offsetX, offsetY), false, THROUGH.loft);
  ball.backspin = true;
  ball.runOnto = receiver;
}
