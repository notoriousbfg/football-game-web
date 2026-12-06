import { HALF_LENGTH, HALF_WIDTH, HEADER, KEEPER, PITCH, PLAYER, SKILL } from '../config';
import { clamp, lerp, turnTowards, type Vec2 } from '../core/math';
import { attackDirection, type Player, type World } from './types';

/** A team-mate must be at least this many metres deeper to count as "behind". */
const BACK_PASS_MIN_DEPTH = 4;

/** Below this speed a player counts as standing still. */
export const STANDING_SPEED = 0.6;

/**
 * Moves a player with momentum.
 *
 * `move` says where the player wants to go (length 0..1). Rather than
 * snapping to that direction, the current velocity is pulled towards the
 * wanted velocity at a limited rate. That is what makes arrow-key movement
 * feel fluid: changes of direction become short curves, and starting and
 * stopping take a moment. `agility` scales how quickly the pull happens:
 * below 1 the curves are wider and stopping takes longer.
 */
export function movePlayer(player: Player, move: Vec2, maxSpeed: number, dt: number, agility = 1): void {
  const { vel } = player;
  const wantsToMove = move.x !== 0 || move.y !== 0;

  // Someone being held off by the player on the ball can't reach their full speed.
  maxSpeed *= player.heldBack;
  const changeX = move.x * maxSpeed - vel.x;
  const changeY = move.y * maxSpeed - vel.y;
  const change = Math.hypot(changeX, changeY);
  const maxChange = (wantsToMove ? PLAYER.acceleration : PLAYER.braking) * agility * dt;

  if (change <= maxChange) {
    vel.x += changeX;
    vel.y += changeY;
  } else {
    vel.x += (changeX / change) * maxChange;
    vel.y += (changeY / change) * maxChange;
  }

  // Strides get longer the faster they go, so the legs don't just whirr round quicker.
  const speed = Math.hypot(vel.x, vel.y);
  const quickness = clamp(
    (speed - PLAYER.shortCycleSpeed) / (PLAYER.longCycleSpeed - PLAYER.shortCycleSpeed),
    0,
    1,
  );
  player.stride += (speed * dt) / lerp(PLAYER.shortCycle, PLAYER.longCycle, quickness);
  advance(player, dt);
}

/** A player sliding or diving can't steer: they keep their direction while friction slows them. */
export function slidePlayer(player: Player, friction: number, dt: number): void {
  const { vel } = player;
  const speed = Math.hypot(vel.x, vel.y);
  if (speed > 0) {
    const slowed = Math.max(0, speed - friction * dt) / speed;
    vel.x *= slowed;
    vel.y *= slowed;
  }
  advance(player, dt);
}

function advance(player: Player, dt: number): void {
  const { pos, vel } = player;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;

  // Players may leave the pitch but not climb the advertising boards.
  const limitX = HALF_LENGTH + PITCH.runoff - 1;
  const limitY = HALF_WIDTH + PITCH.runoff - 1;
  pos.x = clamp(pos.x, -limitX, limitX);
  pos.y = clamp(pos.y, -limitY, limitY);
}

/** Turns the body to follow the direction of travel. */
export function faceVelocity(player: Player, dt: number): void {
  const { vel } = player;
  if (Math.hypot(vel.x, vel.y) < STANDING_SPEED) return;
  player.facing = turnTowards(player.facing, Math.atan2(vel.y, vel.x), PLAYER.turnRate * dt);
}

/** Turns the body towards a point on the pitch. */
export function facePoint(player: Player, point: Vec2, dt: number): void {
  const angle = Math.atan2(point.y - player.pos.y, point.x - player.pos.x);
  player.facing = turnTowards(player.facing, angle, PLAYER.turnRate * dt);
}

/** Sliding or diving: committed to a direction and not on their feet. */
/** How far off the ground a player is right now, in metres: a keeper jumping or diving, or anyone going up for a header. */
export function jumpLiftOf(player: Player): number {
  if (player.action === 'jump') {
    return KEEPER.jumpHeight * Math.sin((Math.PI * player.actionTime) / KEEPER.jumpDuration);
  }
  if (player.action === 'header') {
    return HEADER.jumpHeight * Math.sin((Math.PI * player.actionTime) / HEADER.jumpDuration);
  }
  if (player.action === 'jumpForJoy') {
    return SKILL.jumpHeight * Math.sin((Math.PI * player.actionTime) / SKILL.jumpDuration);
  }
  if (isDivingHigh(player)) {
    const peak = clamp(player.diveHeight - KEEPER.stretchReach, 0, KEEPER.maxDiveLift);
    return peak * Math.sin((Math.PI * player.actionTime) / KEEPER.diveAirTime);
  }
  return 0;
}

/** Is this keeper in the upward part of a dive for a high shot (as opposed to going down for a low one, or already landed)? */
export function isDivingHigh(player: Player): boolean {
  return (
    player.action === 'dive' &&
    player.diveHeight >= KEEPER.lowDiveBelow &&
    player.actionTime < KEEPER.diveAirTime
  );
}

export function isOnTheFloor(player: Player): boolean {
  return player.action === 'slideTackle' || player.action === 'dive' || player.action === 'kneeSlide';
}

const runMove = { x: 0, y: 0 };

/**
 * Heads for a point at up to `speed`, easing off on arrival so the player
 * settles on it. With less `agility` (see movePlayer) they take longer to
 * stop, so they start easing off from further out.
 */
export function runTowards(player: Player, point: Vec2, speed: number, dt: number, agility = 1): void {
  const offsetX = point.x - player.pos.x;
  const offsetY = point.y - player.pos.y;
  const distance = Math.hypot(offsetX, offsetY);

  // The fastest they can be going and still pull up at the point.
  const stoppingSpeed = Math.sqrt(2 * PLAYER.acceleration * agility * distance);
  const effort = distance > 1e-6 ? Math.min(1, distance, stoppingSpeed / speed) / distance : 0;
  runMove.x = offsetX * effort;
  runMove.y = offsetY * effort;
  movePlayer(player, runMove, speed, dt, agility);
}

/** Nudges apart any two players standing on top of each other. */
export function separatePlayers(players: Player[]): void {
  const space = PLAYER.personalSpace;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (isOnTheFloor(a)) continue;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (isOnTheFloor(b)) continue;

      const offsetX = b.pos.x - a.pos.x;
      const offsetY = b.pos.y - a.pos.y;
      const distance = Math.hypot(offsetX, offsetY);
      if (distance >= space || distance < 1e-6) continue;

      const push = (space - distance) / 2 / distance;
      a.pos.x -= offsetX * push;
      a.pos.y -= offsetY * push;
      b.pos.x += offsetX * push;
      b.pos.y += offsetY * push;
    }
  }
}

/** The closest outfield team-mate who is nearer their own goal than this player: the one to pass back to. */
export function nearestTeamMateBehind(world: World, player: Player): Player | null {
  const direction = attackDirection(player.team);
  let nearest: Player | null = null;
  let nearestDistance = Infinity;
  for (const mate of world.players) {
    if (mate === player || mate.team !== player.team || !mate.slot) continue;
    const behindBy = (player.pos.x - mate.pos.x) * direction;
    if (behindBy < BACK_PASS_MIN_DEPTH) continue;
    const distance = Math.hypot(mate.pos.x - player.pos.x, mate.pos.y - player.pos.y);
    if (distance < nearestDistance) {
      nearest = mate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/** Distance from a player to the nearest opponent. */
export function spaceAround(world: World, player: Player): number {
  let space = Infinity;
  for (const other of world.players) {
    if (other.team === player.team) continue;
    space = Math.min(space, Math.hypot(other.pos.x - player.pos.x, other.pos.y - player.pos.y));
  }
  return space;
}
