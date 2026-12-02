import { BALL, HALF_LENGTH, HALF_WIDTH, KEEPER, PITCH } from '../config';
import { clamp, lerp, type Vec2 } from '../core/math';
import { runSpeedOf } from './attributes';
import { timeToReachBall } from './forecast';
import { groundKick, lobKick, passSpeedToReach } from './kicks';
import { facePoint, runTowards, spaceAround } from './player';
import { attackDirection, inOwnPenaltyArea, type Ball, type Player, type World } from './types';

const target = { x: 0, y: 0 };
const scratch = { x: 0, y: 0 };

/**
 * What a goalkeeper does when nobody is driving them from the keyboard:
 *  - normally they shuffle along the line, level with the ball
 *  - they move across to meet a shot, and dive if it is out of reach
 *  - they get under a high ball dropping in their goal area, and jump to catch it
 *  - they come out for a slow loose ball in their box
 *  - they run out of the box to sweep up a loose ball if no opponent is near it
 *  - once they have the ball they pick it up, hold it a moment, then release it
 *
 * The user's keeper becomes the controlled player on getting the ball, so
 * from then on what to do with it is the user's choice.
 *
 * Catching and parrying happen where the ball meets players, in ball.ts.
 */
export function updateKeeper(world: World, keeper: Player, dt: number): void {
  const { ball } = world;

  if (ball.owner === keeper) {
    runTowards(keeper, keeper.pos, KEEPER.speed, dt);
    target.x = 0;
    target.y = keeper.pos.y;
    facePoint(keeper, target, dt);
    // In the box they pick it up and take their time. Outside it they can't
    // use their hands, so it is kicked away almost at once.
    const inBox = inOwnPenaltyArea(keeper.team, keeper.pos.x, keeper.pos.y);
    const wait = inBox ? KEEPER.pickUpDelay + KEEPER.holdTime : KEEPER.sweepKickDelay;
    if (ball.ownedFor >= wait) distribute(world, keeper);
    return;
  }

  const lineX = -attackDirection(keeper.team) * (HALF_LENGTH - KEEPER.lineOffset);
  const coverLimit = PITCH.goalWidth / 2 - 0.4;
  const live = world.phase === 'play';

  if (live && shouldJump(keeper, ball)) {
    keeper.action = 'jump';
    keeper.actionTime = 0;
    return;
  }

  if (live && shouldComeOut(keeper, ball)) {
    runTowards(keeper, ball.pos, KEEPER.chaseSpeed, dt);
  } else if (live && canSweepUp(world, keeper, target)) {
    // A loose ball nobody else is near: run out and meet it.
    runTowards(keeper, target, KEEPER.sweepSpeed, dt);
  } else if (live && highBallDropsInGoalArea(keeper, ball, target)) {
    // A cross or lob dropping near goal: get underneath it.
    runTowards(keeper, target, KEEPER.chaseSpeed, dt);
  } else {
    // Against a shot, shuffle towards where it will arrive, and dive if that isn't
    // going to be enough. Otherwise stay level with the ball.
    const arrivalY = live ? whereShotArrives(ball, lineX) : null;
    if (arrivalY !== null && shouldDive(world, keeper, arrivalY)) {
      startDive(keeper, ball, arrivalY);
      return;
    }
    target.x = lineX;
    target.y = clamp(arrivalY ?? ball.pos.y, -coverLimit, coverLimit);
    runTowards(keeper, target, KEEPER.speed, dt);
  }
  facePoint(keeper, ball.pos, dt);
}

/** Advances a dive or jump in progress. The extra reach it gives is applied in ball.ts. */
export function updateSave(keeper: Player, dt: number): void {
  keeper.actionTime += dt;
  const duration = keeper.action === 'jump' ? KEEPER.jumpDuration : KEEPER.diveDuration;
  if (keeper.actionTime >= duration) keeper.action = 'none';
}

/**
 * Jump when the ball is about to pass overhead: close enough to reach
 * sideways, but higher than the keeper can reach with their feet on the ground.
 */
function shouldJump(keeper: Player, ball: Ball): boolean {
  if (ball.owner || (ball.lastKicker === keeper && ball.pickupLock > 0)) return false;

  const time = KEEPER.jumpLookAhead;
  const x = ball.pos.x + ball.vel.x * time;
  const y = ball.pos.y + ball.vel.y * time;
  const z = ball.pos.z + ball.vel.z * time - 0.5 * BALL.gravity * time * time;

  const overhead = Math.hypot(x - keeper.pos.x, y - keeper.pos.y) <= KEEPER.reach;
  return overhead && z > KEEPER.reachHeight && z <= KEEPER.reachHeight + KEEPER.jumpHeight;
}

/**
 * If the ball is in the air and will come down to catching height inside
 * this keeper's goal area soon, writes where into `out` and returns true.
 */
function highBallDropsInGoalArea(keeper: Player, ball: Ball, out: { x: number; y: number }): boolean {
  if (ball.owner || ball.pos.z <= KEEPER.reachHeight) return false;

  // Time for the ball to fall to catching height, from the projectile equation.
  const drop = ball.pos.z - KEEPER.catchHeight;
  const underRoot = ball.vel.z * ball.vel.z + 2 * BALL.gravity * drop;
  if (underRoot < 0) return false;
  const time = (ball.vel.z + Math.sqrt(underRoot)) / BALL.gravity;
  if (time > KEEPER.highBallWindow) return false;

  out.x = ball.pos.x + ball.vel.x * time;
  out.y = ball.pos.y + ball.vel.y * time;
  const fromGoalLine = HALF_LENGTH + out.x * attackDirection(keeper.team);
  return fromGoalLine >= 0 && fromGoalLine <= PITCH.goalAreaDepth && Math.abs(out.y) <= PITCH.goalAreaWidth / 2;
}

/**
 * Dive when a shot on target is about to arrive too far away to reach
 * standing up. How quickly the keeper reacts to the shot depends on skill,
 * so a close-range shot can beat a slow keeper before they move.
 */
function shouldDive(world: World, keeper: Player, arrivalY: number): boolean {
  const { ball } = world;
  const onTarget = Math.abs(arrivalY) <= PITCH.goalWidth / 2 + 0.5;
  const outOfReach = Math.abs(arrivalY - keeper.pos.y) > KEEPER.reach;
  const hasReacted = ball.looseFor >= world.teams[keeper.team].skill.keeperReaction;
  return onTarget && outOfReach && hasReacted && shotArrivesIn <= KEEPER.diveTime;
}

function startDive(keeper: Player, ball: Ball, arrivalY: number): void {
  const side = arrivalY > keeper.pos.y ? 1 : -1;
  keeper.action = 'dive';
  keeper.actionTime = 0;

  // How high the shot will be when it gets here decides what kind of dive it is.
  const time = shotArrivesIn;
  const arrivalHeight = ball.pos.z + ball.vel.z * time - 0.5 * BALL.gravity * time * time;
  keeper.diveHeight = Math.max(0, arrivalHeight);

  keeper.vel.x = 0;
  keeper.vel.y = side * KEEPER.diveSpeed;
  keeper.facing = (side * Math.PI) / 2;
}

/** Seconds until the shot found by whereShotArrives reaches the line. */
let shotArrivesIn = 0;

/**
 * If the loose ball is travelling towards this keeper's line and will get
 * there soon, returns where along the line the keeper expects it to cross.
 * Otherwise null.
 *
 * For a straight shot that is simply where it is heading. A curling shot
 * will finish somewhere else, and the keeper's guess lies between the two.
 */
function whereShotArrives(ball: Ball, lineX: number): number | null {
  if (ball.owner || ball.vel.x === 0) return null;
  const time = (lineX - ball.pos.x) / ball.vel.x;
  if (time <= 0 || time > KEEPER.reactionWindow) return null;
  shotArrivesIn = time;

  const looksLike = ball.pos.y + ball.vel.y * time;
  if (ball.spin === 0) return looksLike;
  return lerp(looksLike, whereCurlingShotArrives(ball, lineX) ?? looksLike, KEEPER.curveRead);
}

const CURL_STEP = 1 / 60;

/**
 * Follows a curling ball forward in small steps, turning its direction as
 * flyBall does, until it reaches the line. Returns where it crosses, or
 * null if it bends away and never gets there.
 */
function whereCurlingShotArrives(ball: Ball, lineX: number): number | null {
  const speed = Math.hypot(ball.vel.x, ball.vel.y);
  let heading = Math.atan2(ball.vel.y, ball.vel.x);
  let x = ball.pos.x;
  let y = ball.pos.y;
  const startedBefore = x < lineX;

  for (let time = 0; time < KEEPER.reactionWindow; time += CURL_STEP) {
    heading += ball.spin * CURL_STEP;
    x += Math.cos(heading) * speed * CURL_STEP;
    y += Math.sin(heading) * speed * CURL_STEP;
    if (x < lineX !== startedBefore) {
      shotArrivesIn = time;
      return y;
    }
  }
  return null;
}

function shouldComeOut(keeper: Player, ball: Ball): boolean {
  if (ball.owner || (ball.lastKicker === keeper && ball.pickupLock > 0)) return false;
  if (!inOwnPenaltyArea(keeper.team, ball.pos.x, ball.pos.y)) return false;
  return Math.hypot(ball.vel.x, ball.vel.y) < KEEPER.chaseBallSpeed;
}

/**
 * Is there a loose ball near enough to goal that the keeper would reach it
 * comfortably before any opponent? If so, where to meet it is written into `out`.
 */
function canSweepUp(world: World, keeper: Player, out: Vec2): boolean {
  const { ball } = world;
  if (ball.owner || ball.isShot || (ball.lastKicker === keeper && ball.pickupLock > 0)) return false;

  const mine = timeToReachBall(ball, keeper, KEEPER.sweepSpeed, true, out);
  const ownGoalLine = -attackDirection(keeper.team) * HALF_LENGTH;
  if (Math.abs(out.x - ownGoalLine) > KEEPER.sweepRange) return false;
  if (Math.abs(out.x) > HALF_LENGTH || Math.abs(out.y) > HALF_WIDTH) return false;

  for (const other of world.players) {
    if (other.team === keeper.team) continue;
    const theirs = timeToReachBall(ball, other, runSpeedOf(other), true, scratch);
    if (theirs < mine + KEEPER.sweepMargin) return false;
  }
  return true;
}

/**
 * Give the ball back to play. A short pass is only on if the nearest
 * team-mate is unmarked. Otherwise it goes long, to whichever team-mate
 * up the pitch has the most room.
 */
export function distribute(world: World, keeper: Player): void {
  const { ball } = world;
  const direction = attackDirection(keeper.team);
  const onsideUpTo = world.teams[keeper.team].offsideLine;

  let nearest: Player | null = null;
  let nearestDistance = Infinity;
  let longTarget: Player | null = null;
  let mostSpace = 0;

  for (const mate of world.players) {
    if (mate === keeper || mate.team !== keeper.team) continue;
    const distance = Math.hypot(mate.pos.x - ball.pos.x, mate.pos.y - ball.pos.y);
    if (distance < nearestDistance) {
      nearest = mate;
      nearestDistance = distance;
    }

    // A long kick must go up the pitch, to someone who isn't offside.
    const upField = (mate.pos.x - ball.pos.x) * direction > 0;
    const offside = mate.pos.x * direction + HALF_LENGTH > onsideUpTo;
    if (!upField || offside || distance < KEEPER.longKickMin || distance > KEEPER.longKickMax) continue;
    const space = spaceAround(world, mate);
    if (space > mostSpace) {
      longTarget = mate;
      mostSpace = space;
    }
  }
  if (!nearest) return;

  const shortIsSafe = spaceAround(world, nearest) >= KEEPER.shortPassSpace;
  const receiver = shortIsSafe || !longTarget ? nearest : longTarget;
  const offsetX = receiver.pos.x - ball.pos.x;
  const offsetY = receiver.pos.y - ball.pos.y;
  const angle = Math.atan2(offsetY, offsetX);
  const distance = Math.hypot(offsetX, offsetY);

  if (receiver === nearest && distance < KEEPER.longKickMin) groundKick(ball, keeper, angle, passSpeedToReach(distance));
  else lobKick(ball, keeper, angle, distance);
}
