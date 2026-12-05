import { interceptReachOf } from './attributes';
import { rollDie } from './dice';
import { AI, BALL, CONTACT, HALF_LENGTH, HALF_WIDTH, KEEPER, KICK, PITCH, PLAYER, RESTART, THROUGH } from '../config';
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
    const { x, y, z } = ball.pos;
    flyBall(ball, dt);
    if (world.phase === 'play') hitWoodwork(ball, x, y, z);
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

/**
 * The goal frame. A ball that crosses a goal line close enough to a post
 * or the crossbar hits it and comes off at an angle that depends on where
 * it struck: square on, it comes straight back out; off the inside edge it
 * can go in; off the outside or the top it goes wide or over.
 *
 * `fromX, fromY, fromZ` is where the ball was before this step, so the
 * exact point where it crossed the line can be worked out.
 */
function hitWoodwork(ball: Ball, fromX: number, fromY: number, fromZ: number): void {
  const { pos, vel } = ball;
  const crossed = Math.abs(fromX) <= HALF_LENGTH && Math.abs(pos.x) > HALF_LENGTH;
  if (!crossed) return;

  // Where on the goal line it crossed.
  const along = (HALF_LENGTH - Math.abs(fromX)) / (Math.abs(pos.x) - Math.abs(fromX));
  const y = lerp(fromY, pos.y, along);
  const z = lerp(fromZ, pos.z, along);

  const radius = CONTACT.woodworkRadius;
  const post = PITCH.goalWidth / 2;
  const bar = PITCH.goalHeight;
  // How far outside the nearer post it is (negative: inside it), and how far above the bar.
  const outsidePost = Math.abs(y) - post;
  const aboveBar = z - bar;

  // The direction the frame pushes the ball in: back out towards the pitch,
  // tilted sideways (off a post) or up or down (off the bar) by how far off
  // centre it struck.
  const end = Math.sign(pos.x);
  let pushY = 0;
  let pushZ = 0;
  if (Math.abs(outsidePost) < radius && z < bar + radius) pushY = Math.sign(y) * (outsidePost / radius);
  else if (Math.abs(aboveBar) < radius && Math.abs(y) < post + radius) pushZ = aboveBar / radius;
  else return;
  const pushX = -end * Math.sqrt(1 - pushY * pushY - pushZ * pushZ);

  const into = vel.x * pushX + vel.y * pushY + vel.z * pushZ;
  if (into >= 0) return;
  const kick = -(1 + CONTACT.woodworkBounce) * into;
  vel.x += kick * pushX;
  vel.y += kick * pushY;
  vel.z += kick * pushZ;

  // It comes off from the spot it struck. One that is now heading back out
  // never crossed the line.
  pos.y = y;
  pos.z = z;
  if (vel.x * end <= 0) pos.x = end * (HALF_LENGTH - 0.01);
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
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

/**
 * The ball comes off the keeper. Where it goes depends on where it struck
 * them and how hard: see KEEPER.parrySpeed and the settings after it.
 */
function parry(ball: Ball, keeper: Player): void {
  const speed = Math.hypot(ball.vel.x, ball.vel.y);
  // Which side of the keeper it hit: -1 or 1 for one they only just got a hand to, 0 for straight at them.
  const side = clamp((ball.pos.y - keeper.pos.y) / reachOf(keeper), -1, 1);
  const luck = (Math.random() * 2 - 1) * KEEPER.parrySpread;
  const angle = side * KEEPER.parrySideways + luck;
  const [least, most] = KEEPER.parryKeeps;
  const kept = Math.max(KEEPER.parrySpeed, speed * lerp(least, most, Math.random()));

  const outFromGoal = attackDirection(keeper.team);
  ball.vel.x = outFromGoal * Math.cos(angle) * kept;
  ball.vel.y = Math.sin(angle) * kept;
  ball.vel.z = Math.random() * KEEPER.parryLift;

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

  if (!nearest) return;
  if (getsAway(ball, nearest)) heavyTouch(world, nearest);
  else giveBall(world, nearest);
}

/**
 * Is this ball arriving too fast for the player to kill it with their
 * first touch? Decided by a roll of their dribbling: see CONTACT.controlSpeed.
 */
function getsAway(ball: Ball, player: Player): boolean {
  const arriving = Math.hypot(ball.vel.x - player.vel.x, ball.vel.y - player.vel.y);
  const intercepting = ball.lastKicker !== null && ball.lastKicker.team !== player.team;
  const roll = rollDie(player.attributes.dribbling);
  const manageable = CONTACT.controlSpeed[roll - 1] * (intercepting ? CONTACT.interceptHarder : 1);
  return arriving > manageable;
}

/**
 * A first touch that gets away. The ball comes off the player, slower, and
 * is loose again. A team-mate's pass is pushed out in front of them, where
 * they may still get to it first; an opponent's pass is only deflected, and
 * carries on roughly the way it was going.
 */
function heavyTouch(world: World, player: Player): void {
  const { ball } = world;
  const intercepting = ball.lastKicker !== null && ball.lastKicker.team !== player.team;
  const speed = Math.hypot(ball.vel.x, ball.vel.y);
  const [least, most] = CONTACT.touchKeeps;
  const kept = speed * lerp(least, most, Math.random());

  const luck = Math.random() * 2 - 1;
  const angle = intercepting
    ? Math.atan2(ball.vel.y, ball.vel.x) + luck * CONTACT.deflectSpread
    : player.facing + luck * CONTACT.touchSpread;
  ball.vel.x = player.vel.x + Math.cos(angle) * kept;
  ball.vel.y = player.vel.y + Math.sin(angle) * kept;
  ball.vel.z = Math.random() * CONTACT.touchLift;

  // Touching the ball from an offside position is the offence, controlled or not.
  if (world.offsideSuspects.has(player)) world.pendingOffside = player;
  world.offsideSuspects.clear();

  // It counts as the last touch, for throw-ins, corners and offside.
  ball.lastKicker = player;
  ball.pickupLock = CONTACT.touchLock;
  ball.justKicked = true;
  ball.runOnto = null;
  ball.fromRestart = null;
  ball.isShot = false;
  ball.spin = 0;
  ball.backspin = false;
}

/** Is the ball travelling away from this player, having already gone by? */
function hasGonePast(ball: Ball, player: Player): boolean {
  const towardsPlayer = ball.vel.x * (player.pos.x - ball.pos.x) + ball.vel.y * (player.pos.y - ball.pos.y);
  return towardsPlayer < 0;
}

/**
 * A shot hit hard is too hot to trap. It bounces off anyone it actually
 * hits on the way: an opponent making a block, or a team-mate who is in the way.
 */
function blockShot(world: World): void {
  const { ball } = world;
  for (const player of world.players) {
    if (player.role === 'keeper' || player === ball.lastKicker) continue;
    if (isTouching(ball, player)) {
      bounceOffBody(ball, player);
      return;
    }
  }
}
