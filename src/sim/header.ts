import { DICE, HALF_LENGTH, HEADER, KICK } from '../config';
import type { Intent } from '../core/input';
import { angleBetween } from '../core/math';
import { findReceiver } from './actions';
import { shootingNowOf } from './attributes';
import { kickBall } from './ball';
import { kickError, rollDie } from './dice';
import { passSpeedToReach } from './kicks';
import { jumpLiftOf } from './player';
import { attackDirection, type Ball, type Player, type World } from './types';

/**
 * Heading a ball that is in the air.
 *
 * Tapping shoot while the ball is in the air makes your player jump. If the
 * ball comes within reach of their head while they are up, they head it, so
 * the jump has to be timed: the higher the ball, the nearer the top of the
 * jump they must be when it arrives. Once off the ground they can't steer.
 *
 * Like a kick, a header is assisted: aimed at goal it goes for goal,
 * otherwise it is nodded to a team-mate in the direction held.
 */
export function updateHeader(world: World, intent: Intent): void {
  const { ball } = world;
  if (ball.owner) return;

  const player = world.controlled;
  const inTheAir = ball.pos.z > HEADER.minHeight || ball.vel.z > 0;
  const canJump = player.action === 'none' && player.role !== 'keeper' && player.stunTimer <= 0;
  if (intent.head && inTheAir && canJump) {
    player.action = 'header';
    player.actionTime = 0;
  }

  // They get one touch per jump: not a second go at a ball they have just headed.
  const alreadyHeaded = ball.lastKicker === player && ball.pickupLock > 0;
  if (player.action !== 'header' || alreadyHeaded || !canHead(ball, player)) return;

  if (world.offsideSuspects.has(player)) world.pendingOffside = player;
  else headBall(world, player, intent);
}

/** Is the ball within reach of this player's head right now? */
function canHead(ball: Ball, player: Player): boolean {
  const headHeight = HEADER.standingReach + jumpLiftOf(player);
  if (ball.pos.z < HEADER.minHeight || ball.pos.z > headHeight) return false;
  return Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y) <= HEADER.reach;
}

/** Advances a jump for a header until the player is back on the ground. */
export function updateHeaderJump(player: Player, dt: number): void {
  player.actionTime += dt;
  if (player.actionTime >= HEADER.jumpDuration) player.action = 'none';
}

function headBall(world: World, player: Player, intent: Intent): void {
  const { ball } = world;
  const { move } = intent;
  const goalX = attackDirection(player.team) * HALF_LENGTH;
  const towardsGoal = Math.atan2(-ball.pos.y, goalX - ball.pos.x);
  const goalDistance = Math.hypot(goalX - ball.pos.x, ball.pos.y);

  // Aim where the arrows point, or at goal if none are held.
  const aiming = move.x !== 0 || move.y !== 0;
  const aim = aiming ? Math.atan2(move.y, move.x) : towardsGoal;

  let angle = aim;
  let speed: number = HEADER.looseSpeed;
  let lift: number = HEADER.passLift;

  const atGoal =
    goalDistance <= HEADER.shotRange && angleBetween(aim, towardsGoal) <= KICK.shotAssistCone;
  if (atGoal) {
    const targetY = Math.sign(move.y) * KICK.shotCornerOffset;
    angle = Math.atan2(targetY - ball.pos.y, goalX - ball.pos.x);
    speed = HEADER.shotSpeed;
    lift = HEADER.shotLift;
  } else {
    const receiver = findReceiver(world, player, aim, null);
    if (receiver) {
      const offsetX = receiver.pos.x - ball.pos.x;
      const offsetY = receiver.pos.y - ball.pos.y;
      angle = Math.atan2(offsetY, offsetX);
      speed = Math.min(HEADER.maxPassSpeed, passSpeedToReach(Math.hypot(offsetX, offsetY)));
    }
  }

  // Like any kick, a header is only as good as the roll: shooting for one at goal, passing otherwise.
  const roll = rollDie(atGoal ? shootingNowOf(player) : player.attributes.passing.accuracy);
  angle += kickError(roll, atGoal ? DICE.shotAngle : DICE.passAngle);

  kickBall(ball, player, Math.cos(angle) * speed, Math.sin(angle) * speed, lift);
  ball.isShot = atGoal;
}
