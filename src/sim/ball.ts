import { interceptReachOf } from './attributes';
import { AI, BALL, HALF_LENGTH, HALF_WIDTH, KEEPER, KICK, PITCH, PLAYER, RESTART, THROUGH } from '../config';
import { clamp, damp, lerp } from '../core/math';
import { isOnTheFloor, jumpLiftOf } from './player';
import {
  attackDirection,
  isHoldingInHands,
  isUserTeam,
  type Ball,
  type Player,
  type World,
} from './types';

/** Advances the ball by one step: carried or in free flight, then contact with players. */
export function updateBall(world: World, dt: number): void {
  const { ball } = world;
  ball.pickupLock = Math.max(0, ball.pickupLock - dt);

  if (ball.owner) {
    ball.looseFor = 0;
    carry(world, ball.owner, dt);
  } else {
    ball.looseFor += dt;
    flyBall(ball, dt);
  }

  if (world.phase !== 'play') return;

  for (const player of world.players) {
    if (player.role === 'keeper') meetKeeper(world, player);
  }

  if (!ball.owner) gatherLooseBall(world);
}

/** Hands the ball to a player. If they are on the user's team, the keyboard follows it. */
export function giveBall(world: World, player: Player): void {
  const { ball } = world;

  // Receiving the ball from an offside position is the offence.
  if (world.offsideSuspects.has(player)) world.pendingOffside = player;
  world.offsideSuspects.clear();

  ball.owner = player;
  ball.lastStriker = player;
  ball.ownedFor = 0;
  ball.heldStillFor = 0;
  ball.fromRestart = null;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
  ball.runOnto = null;
  if (isUserTeam(player)) world.controlled = player;
}

/** Puts the ball in flight and marks who kicked it. */
export function kickBall(ball: Ball, kicker: Player, vx: number, vy: number, vz: number): void {
  ball.owner = null;
  ball.lastKicker = kicker;
  ball.lastStriker = kicker;
  ball.pickupLock = BALL.pickupLockTime;
  ball.justKicked = true;
  ball.runOnto = null;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
  ball.vel.x = vx;
  ball.vel.y = vy;
  ball.vel.z = vz;

  kicker.kickTimer = PLAYER.kickAnimationTime;
  kicker.facing = Math.atan2(vy, vx);
}

/**
 * Sends the ball rolling away after a challenge. `toucher` is whoever made
 * contact, and can't gather it again for `lockTime` seconds.
 */
export function knockBallLoose(
  ball: Ball,
  toucher: Player,
  angle: number,
  speed: number,
  lockTime: number,
): void {
  ball.owner = null;
  ball.lastKicker = toucher;
  ball.pickupLock = lockTime;
  ball.justKicked = true;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
  ball.vel.x = Math.cos(angle) * speed;
  ball.vel.y = Math.sin(angle) * speed;
  ball.vel.z = 0;
}

/** The ball chases a spot just in front of the owner: at their feet, or held in the hands. */
function carry(world: World, owner: Player, dt: number): void {
  const { ball } = world;
  const throwing = world.restart?.kind === 'throwIn';
  // During a goal kick or free kick the ball stays on the ground, even for a keeper.
  const inHands = throwing || (!world.restart && isHoldingInHands(ball));
  const height = throwing ? RESTART.throwHeight : inHands ? KEEPER.holdHeight : 0;
  const reach = inHands ? KEEPER.holdDistance : BALL.carryDistance;
  const targetX = owner.pos.x + Math.cos(owner.facing) * reach;
  const targetY = owner.pos.y + Math.sin(owner.facing) * reach;

  ball.ownedFor += dt;
  const dawdling = Math.hypot(owner.vel.x, owner.vel.y) < AI.dawdleSpeed;
  ball.heldStillFor = dawdling ? ball.heldStillFor + dt : 0;
  ball.pos.x = damp(ball.pos.x, targetX, BALL.carryStiffness, dt);
  ball.pos.y = damp(ball.pos.y, targetY, BALL.carryStiffness, dt);
  ball.pos.z = damp(ball.pos.z, height, BALL.carryStiffness, dt);
  ball.vel.x = owner.vel.x;
  ball.vel.y = owner.vel.y;
  ball.vel.z = 0;
}

/** Free ball: gravity, bouncing, rolling friction and the advertising boards. */
export function flyBall(ball: Ball, dt: number): void {
  const { pos, vel } = ball;

  const airborne = pos.z > 0 || vel.z > 0;
  if (airborne) vel.z -= BALL.gravity * dt;

  // A ball hit with curl swerves: its direction of travel turns steadily.
  if (ball.spin !== 0) {
    const turn = ball.spin * dt;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const turnedX = vel.x * cos - vel.y * sin;
    vel.y = vel.x * sin + vel.y * cos;
    vel.x = turnedX;
  }

  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;

  if (pos.z <= 0) {
    pos.z = 0;
    if (vel.z < -BALL.minBounceSpeed) {
      vel.z = -vel.z * BALL.bounciness;
      // Backspin makes the ball check on its first bounce instead of skidding on.
      const grip = ball.backspin ? THROUGH.landingGrip : BALL.bounceGrip;
      ball.backspin = false;
      vel.x *= grip;
      vel.y *= grip;
    } else {
      vel.z = 0;
    }
  }

  const rolling = pos.z === 0 && vel.z === 0;
  if (rolling) {
    const speed = Math.hypot(vel.x, vel.y);
    if (speed > 0) {
      const slowed = Math.max(0, speed - BALL.rollingFriction * dt) / speed;
      vel.x *= slowed;
      vel.y *= slowed;
    }
    if (speed < BALL.spinStopSpeed) ball.spin = 0;
  }

  // There are no throw-ins or corners yet, so the boards keep the ball in.
  const limitX = HALF_LENGTH + PITCH.runoff;
  const limitY = HALF_WIDTH + PITCH.runoff;
  if (Math.abs(pos.x) > limitX) {
    pos.x = Math.sign(pos.x) * limitX;
    vel.x *= -BALL.deflection;
  }
  if (Math.abs(pos.y) > limitY) {
    pos.y = Math.sign(pos.y) * limitY;
    vel.y *= -BALL.deflection;
  }
}

/**
 * A keeper takes the ball off an opponent's feet and catches a loose ball,
 * straight into their hands. A hard shot is sometimes too hot to hold, and
 * is parried out in front of goal instead.
 */
function meetKeeper(world: World, keeper: Player): void {
  const { ball } = world;
  if (ball.owner?.team === keeper.team || keeper.stunTimer > 0) return;
  if (ball.lastKicker === keeper && ball.pickupLock > 0) return;
  if (!isTouching(ball, keeper)) return;

  const closingSpeed = Math.hypot(ball.vel.x - keeper.vel.x, ball.vel.y - keeper.vel.y);
  if (ball.owner || holdsShot(keeper, closingSpeed)) giveBall(world, keeper);
  else parry(ball, keeper);
}

/** Does the keeper hold on to a ball arriving this fast? See KEEPER.catchSpeed. */
function holdsShot(keeper: Player, speed: number): boolean {
  if (speed <= KEEPER.catchSpeed) return true;

  const pace = clamp((speed - KEEPER.catchSpeed) / (KICK.maxShotSpeed - KEEPER.catchSpeed), 0, 1);
  const stretching = keeper.action === 'dive';
  const chance = lerp(1, KEEPER.holdAtFullPace, pace) * (stretching ? KEEPER.holdWhenDiving : 1);
  return Math.random() < chance;
}

/** The keeper pushes the ball away from goal, out into the box, where either team can get to it. */
function parry(ball: Ball, keeper: Player): void {
  const outFromGoal = attackDirection(keeper.team);
  const angle = (Math.random() * 2 - 1) * KEEPER.parrySpread;
  ball.vel.x = outFromGoal * Math.cos(angle) * KEEPER.parrySpeed;
  ball.vel.y = Math.sin(angle) * KEEPER.parrySpeed;
  ball.vel.z = KEEPER.parryLift;

  // A parry counts as the last touch, for corners and offside. The keeper
  // can't gather it again straight away.
  ball.lastKicker = keeper;
  ball.pickupLock = BALL.pickupLockTime;
  ball.justKicked = true;
  ball.runOnto = null;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
}

function isTouching(ball: Ball, body: Player): boolean {
  const height = body.role === 'keeper' ? KEEPER.reachHeight + jumpLiftOf(body) : PLAYER.bodyHeight;
  if (ball.pos.z > height) return false;
  return Math.hypot(ball.pos.x - body.pos.x, ball.pos.y - body.pos.y) < reachOf(body);
}

/** How far from their centre a player can stop the ball. A diving keeper covers the most. */
function reachOf(body: Player): number {
  if (body.role !== 'keeper') return PLAYER.bodyRadius;
  const stretched = body.action === 'dive' && body.actionTime <= KEEPER.diveWindow;
  return stretched ? KEEPER.diveReach : KEEPER.reach;
}

/** The ball rebounds off an outfield player who is in the way of a shot. */
function bounceOffBody(ball: Ball, body: Player): void {
  if (!isTouching(ball, body)) return;

  const radius = reachOf(body);
  const offsetX = ball.pos.x - body.pos.x;
  const offsetY = ball.pos.y - body.pos.y;
  const distance = Math.hypot(offsetX, offsetY);

  // Direction pointing from the body out to the ball.
  const normalX = distance > 1e-6 ? offsetX / distance : 1;
  const normalY = distance > 1e-6 ? offsetY / distance : 0;

  // Only bounce if the ball is moving into the body (relative to the body's own motion).
  const closingSpeed =
    (ball.vel.x - body.vel.x) * normalX + (ball.vel.y - body.vel.y) * normalY;
  if (closingSpeed < 0) {
    const impulse = -(1 + BALL.deflection) * closingSpeed;
    ball.vel.x += impulse * normalX;
    ball.vel.y += impulse * normalY;
  }

  // A parry or a block counts as the last touch, for corners and offside.
  ball.lastKicker = body;
  ball.pickupLock = 0;
  ball.justKicked = true;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;

  ball.pos.x = body.pos.x + normalX * radius;
  ball.pos.y = body.pos.y + normalY * radius;
}

/** The nearest outfield player within reach takes a loose ball. (Keepers catch it in meetKeeper.) */
function gatherLooseBall(world: World): void {
  const { ball } = world;
  if (ball.pos.z > BALL.controlHeight) return;

  if (ball.isShot && Math.hypot(ball.vel.x, ball.vel.y) > BALL.tooHotToControl) {
    blockShot(world);
    return;
  }

  let nearest: Player | null = null;
  let nearestDistance = Infinity;

  for (const player of world.players) {
    if (player.role === 'keeper' || player.stunTimer > 0 || isOnTheFloor(player)) continue;
    if (player === ball.lastKicker && ball.pickupLock > 0) continue;

    // Cutting out an opponent's pass takes anticipation: good interceptors reach further.
    const intercepting = ball.lastKicker !== null && ball.lastKicker.team !== player.team;
    let reach = intercepting ? interceptReachOf(player) : BALL.controlRadius;
    // But not off the passer's toe, and not once it has gone past them:
    // then the ball has to hit them.
    if (intercepting && (ball.looseFor < BALL.releaseTime || hasGonePast(ball, player))) {
      reach = PLAYER.bodyRadius;
    }

    const distance = Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y);
    if (distance <= reach && distance < nearestDistance) {
      nearest = player;
      nearestDistance = distance;
    }
  }

  if (nearest) giveBall(world, nearest);
}

/** Is the ball travelling away from this player, having already gone by? */
function hasGonePast(ball: Ball, player: Player): boolean {
  const towardsPlayer = ball.vel.x * (player.pos.x - ball.pos.x) + ball.vel.y * (player.pos.y - ball.pos.y);
  return towardsPlayer < 0;
}

/**
 * A shot hit hard is too hot to trap. Team-mates of the shooter leave it
 * alone; an opponent it actually hits has blocked it, and it bounces off.
 */
function blockShot(world: World): void {
  const { ball } = world;
  for (const player of world.players) {
    if (player.role === 'keeper' || player.team === ball.lastKicker?.team) continue;
    if (isTouching(ball, player)) {
      bounceOffBody(ball, player);
      return;
    }
  }
}
