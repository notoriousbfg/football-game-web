import { HALF_LENGTH, OFFSIDE } from '../config';
import { attackDirection, type Player, type TeamId, type World } from './types';

/**
 * Offside, in two parts.
 *
 *  1. The moment a ball is played, every team-mate of the kicker standing
 *     beyond the offside line is noted down as a suspect.
 *  2. If a suspect is the next player to touch the ball, that is the
 *     offence (spotted in ball.ts, punished in restarts.ts).
 *
 * The decision is then shown as a freeze-frame of the moment of the pass.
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

  if (offsideSuspects.size > 0) takeSnapshot(world, kicker.team);
}

/** Records where everything is right now, in case this pass is given offside. */
function takeSnapshot(world: World, team: TeamId): void {
  const snapshot = world.passSnapshot;
  world.players.forEach((player, index) => {
    const place = snapshot.players[index];
    place.x = player.pos.x;
    place.y = player.pos.y;
    place.facing = player.facing;
  });
  snapshot.ball.x = world.ball.pos.x;
  snapshot.ball.y = world.ball.pos.y;
  snapshot.ball.z = world.ball.pos.z;
  snapshot.team = team;
  // Back from "metres up the pitch" to a pitch x.
  snapshot.lineX = (offsideLine(world, team) - HALF_LENGTH) * attackDirection(team);
  snapshot.offender = null;
}

/**
 * Starts the offside replay: puts everyone and the ball back where they were
 * when the pass was played, and holds them there (see world.ts) while the
 * renderer draws the lines.
 */
export function startReview(world: World, offender: Player): void {
  const snapshot = world.passSnapshot;
  world.players.forEach((player, index) => {
    const place = snapshot.players[index];
    player.pos.x = place.x;
    player.pos.y = place.y;
    player.facing = place.facing;
    player.vel.x = 0;
    player.vel.y = 0;
    player.action = 'none';
  });

  const { ball } = world;
  ball.owner = null;
  ball.pos.x = snapshot.ball.x;
  ball.pos.y = snapshot.ball.y;
  ball.pos.z = snapshot.ball.z;
  ball.vel.x = ball.vel.y = ball.vel.z = 0;
  ball.spin = 0;
  ball.backspin = false;

  snapshot.offender = offender;
  world.review = snapshot;
}
