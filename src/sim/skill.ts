/**
 * The skill key (V). With the ball it tries a skill move to beat the
 * nearest defender; after your team scores it celebrates.
 *
 * There are two skill moves, chosen by where you are aiming:
 *
 *   a step-over  aiming roughly the way you are already going: a feint,
 *                then a burst of pace straight on
 *   a spin       aiming well away from that: turns sharply on to the new
 *                line without slowing down
 *
 * Either way, if a defender is close it is a dice contest: the dribbler's
 * dribbling against the defender's tackling, and the defender wins a tie.
 * Win, and the defender is wrong-footed for a moment. Lose, and the ball
 * gets away from the dribbler. With nobody close the move just happens.
 *
 * Computer-controlled players use the same moves under the same rules
 * (see ai.ts).
 */
import { SKILL } from '../config';
import type { Intent } from '../core/input';
import { angleBetween } from '../core/math';
import { sprintSpeedOf } from './attributes';
import { knockBallLoose } from './ball';
import { winsContest } from './dice';
import { isOnTheFloor } from './player';
import { otherTeam, USER_TEAM, type Player, type World } from './types';

/** Can this player try a skill move right now? */
export function canTrySkill(world: World, player: Player): boolean {
  const hasBallAtFeet = world.ball.owner === player && player.role !== 'keeper';
  return world.phase === 'play' && hasBallAtFeet && player.action === 'none' && player.skillCooldown <= 0;
}

/** Starts a skill move towards `aim` (an angle on the pitch) and settles the contest with the nearest defender. */
export function startSkillMove(world: World, player: Player, aim: number): void {
  const { ball } = world;
  const spinning = angleBetween(player.facing, aim) > SKILL.spinAbove;

  player.action = spinning ? 'spin' : 'stepOver';
  player.actionTime = 0;
  player.skillCooldown = SKILL.rest;

  const defender = defenderToBeat(world, player);
  if (defender && !winsContest(player.attributes.dribbling, defender.attributes.tackling)) {
    // Beaten to it: the ball squirts away, somewhere in front of the dribbler.
    const angle = player.facing + (Math.random() * 2 - 1) * SKILL.lostSpread;
    knockBallLoose(ball, player, angle, SKILL.lostSpeed, SKILL.lostLock);
    return;
  }
  if (defender) defender.stunTimer = SKILL.wrongFooted;

  // A spin comes out on the new line at the same pace; a step-over bursts straight on.
  const speed = Math.hypot(player.vel.x, player.vel.y);
  const direction = spinning ? aim : player.facing;
  const pace = spinning ? speed : Math.max(speed, sprintSpeedOf(player, true));
  player.facing = direction;
  player.vel.x = Math.cos(direction) * pace;
  player.vel.y = Math.sin(direction) * pace;
}

/** The nearest opponent close enough to the ball to have to be beaten, if there is one. Keepers and anyone off their feet don't count. */
export function defenderToBeat(world: World, player: Player): Player | null {
  const { ball } = world;
  let nearest: Player | null = null;
  let nearestDistance: number = SKILL.range;

  for (const other of world.players) {
    if (other.team === player.team || other.role === 'keeper') continue;
    if (other.stunTimer > 0 || isOnTheFloor(other)) continue;
    const distance = Math.hypot(other.pos.x - ball.pos.x, other.pos.y - ball.pos.y);
    if (distance < nearestDistance) {
      nearest = other;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * After your team scores, the skill key makes your player celebrate: a
 * knee slide the way you are holding, or a jump for joy on the spot.
 */
export function handleCelebration(world: World, intent: Intent): void {
  const player = world.controlled;
  const scored = otherTeam(world.kickOffTeam) === USER_TEAM;
  if (!intent.skill || !scored || player.action !== 'none') return;

  const { move } = intent;
  player.actionTime = 0;
  if (move.x === 0 && move.y === 0) {
    player.action = 'jumpForJoy';
    return;
  }
  player.action = 'kneeSlide';
  player.facing = Math.atan2(move.y, move.x);
  player.vel.x = Math.cos(player.facing) * SKILL.kneeSlideSpeed;
  player.vel.y = Math.sin(player.facing) * SKILL.kneeSlideSpeed;
}

/** Runs the clock on a skill move or celebration until it is over. */
export function updateSkill(player: Player, dt: number): void {
  player.actionTime += dt;
  const lasts =
    player.action === 'kneeSlide' ? SKILL.kneeSlideDuration : player.action === 'jumpForJoy' ? SKILL.jumpDuration : SKILL.duration;
  if (player.actionTime >= lasts) player.action = 'none';
}

/** Is this player in the middle of a skill move or a celebration? */
export function isShowingOff(player: Player): boolean {
  return (
    player.action === 'spin' || player.action === 'stepOver' || player.action === 'jumpForJoy' || player.action === 'kneeSlide'
  );
}

/**
 * How far round from the way they are really facing a player should be
 * drawn, in radians. A spin turns them through a full circle; a step-over
 * sways them from side to side. Nothing in the simulation uses this: it is
 * only for the picture.
 */
export function showTurnOf(player: Player): number {
  const through = player.actionTime / SKILL.duration;
  if (player.action === 'spin') return (1 - through) * 2 * Math.PI;
  if (player.action === 'stepOver') return Math.sin(through * 2 * Math.PI * SKILL.stepOvers) * SKILL.stepOverSway;
  return 0;
}
