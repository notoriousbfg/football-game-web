import { SHIELD } from '../config';
import { angleBetween, clamp, lerp } from '../core/math';
import { isHoldingInHands, type Player, type World } from './types';

/**
 * Holding off.
 *
 * A player on the ball keeps an opponent who is beside or behind them at
 * arm's length: body in the way, arm out. While that lasts the opponent is
 * slowed, by more the stronger the player on the ball is compared with
 * them. It doesn't work on an opponent in front, and nobody can do it at
 * a sprint or while off balance.
 *
 * It is the same rule for both teams.
 */

/** Call once per step, before anyone moves: works out who is being held back, and by how much. */
export function holdOffOpponents(world: World): void {
  for (const player of world.players) player.heldBack = 1;

  const owner = world.ball.owner;
  if (!owner || world.phase !== 'play' || !canShield(world, owner)) return;
  for (const opponent of world.players) {
    if (isHoldingOff(owner, opponent)) opponent.heldBack = slowdown(owner, opponent);
  }
}

/** Is the player on the ball in a state to shield it at all? */
export function canShield(world: World, owner: Player): boolean {
  return (
    owner.role !== 'keeper' &&
    !owner.sprinting &&
    owner.action === 'none' &&
    owner.stunTimer === 0 &&
    !isHoldingInHands(world.ball)
  );
}

/**
 * Is `owner` (who must be able to shield) holding this player off right
 * now? They must be an opponent on their feet, within reach, and not in
 * front. The picture uses this too, to put the arms out.
 */
export function isHoldingOff(owner: Player, opponent: Player): boolean {
  if (opponent.team === owner.team || opponent.action !== 'none') return false;
  const dx = opponent.pos.x - owner.pos.x;
  const dy = opponent.pos.y - owner.pos.y;
  if (Math.hypot(dx, dy) > SHIELD.reach) return false;
  return angleBetween(owner.facing, Math.atan2(dy, dx)) > SHIELD.frontArc;
}

/** What the opponent's top speed is multiplied by. */
function slowdown(owner: Player, opponent: Player): number {
  // 1 when evenly matched, above it when the player on the ball is the stronger.
  const edge = owner.attributes.physical / Math.max(1, opponent.attributes.physical);
  // Evenly matched gets half the effect; `fullEdge` times as strong gets all of it; much weaker gets none.
  const effect = clamp(0.5 + (0.5 * (edge - 1)) / (SHIELD.fullEdge - 1), 0, 1);
  return lerp(1, SHIELD.slowest, effect);
}
