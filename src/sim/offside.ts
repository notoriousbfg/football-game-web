import { HALF_LENGTH, OFFSIDE } from '../config';
import { attackDirection, type TeamId, type World } from './types';

/**
 * Offside, in two parts.
 *
 *  1. The moment a ball is played, every team-mate of the kicker standing
 *     beyond the offside line is noted down as a suspect.
 *  2. If a suspect is the next player to touch the ball, that is the
 *     offence (spotted in ball.ts, punished in restarts.ts).
 *
 * Positions here are measured up the pitch from the attacking team's own
 * goal line (0) to the opposition's (105).
 */

/**
 * The furthest up the pitch `team` may stand without being offside: level
 * with the second-last opponent, the ball, or the halfway line, whichever
 * is furthest forward.
 */
export function offsideLine(world: World, team: TeamId): number {
  const direction = attackDirection(team);

  let last = -Infinity;
  let secondLast = -Infinity;
  for (const player of world.players) {
    if (player.team === team) continue;
    const depth = player.pos.x * direction + HALF_LENGTH;
    if (depth > last) {
      secondLast = last;
      last = depth;
    } else if (depth > secondLast) {
      secondLast = depth;
    }
  }

  const ballDepth = world.ball.pos.x * direction + HALF_LENGTH;
  return Math.max(HALF_LENGTH, ballDepth, secondLast);
}

/** Call when the ball has just been played: notes who is in an offside position. */
export function markOffsidePositions(world: World): void {
  const { ball, offsideSuspects } = world;
  offsideSuspects.clear();

  const kicker = ball.lastKicker;
  if (!kicker) return;
  // You can't be offside straight from a throw-in, corner or kick-off.
  const from = ball.fromRestart;
  const exempt = from === 'throwIn' || from === 'corner' || from === 'kickOff';
  if (exempt || (from === 'goalKick' && !OFFSIDE.fromGoalKicks)) return;

  const direction = attackDirection(kicker.team);
  const line = offsideLine(world, kicker.team) + OFFSIDE.tolerance;
  for (const player of world.players) {
    if (player === kicker || player.team !== kicker.team) continue;
    if (player.pos.x * direction + HALF_LENGTH > line) offsideSuspects.add(player);
  }
}
