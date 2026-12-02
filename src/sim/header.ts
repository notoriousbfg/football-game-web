import { DICE, HALF_LENGTH, HEADER, KICK } from '../config';
import type { Intent } from '../core/input';
import { angleBetween } from '../core/math';
import { findReceiver } from './actions';
import { shootingNowOf } from './attributes';
import { kickBall } from './ball';
import { kickError, rollDie } from './dice';
import { passSpeedToReach } from './kicks';
import { attackDirection, isUserTeam, type Player, type World } from './types';

/**
 * Heading a ball that is in the air.
 *
 * Tapping shoot while a high ball is on its way "calls" the header. It is
 * then played automatically by whichever of the user's players the ball
 * reaches at head height, so the tap doesn't need split-second timing and
 * works whether or not the receiver is the player currently being controlled.
 *
 * Like a kick, a header is assisted: aimed at goal it goes for goal,
 * otherwise it is nodded to a team-mate in the direction held.
 */
export function updateHeader(world: World, intent: Intent, dt: number): void {
  const { ball } = world;

  if (ball.owner) {
    world.header = 0;
    return;
  }

  const inTheAir = ball.pos.z > HEADER.minHeight || ball.vel.z > 0;
  if (intent.head && inTheAir) world.header = HEADER.callTime;
  if (world.header <= 0) return;
  world.header -= dt;

  if (ball.pos.z < HEADER.minHeight || ball.pos.z > HEADER.maxHeight) return;

  for (const player of world.players) {
    if (!isUserTeam(player) || player.role === 'keeper' || player.stunTimer > 0) continue;
    const distance = Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y);
    if (distance > HEADER.reach) continue;

    world.header = 0;
    if (world.offsideSuspects.has(player)) {
      world.pendingOffside = player;
    } else {
      headBall(world, player, intent);
    }
    return;
  }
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
  world.controlled = player;
}
