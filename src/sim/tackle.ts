import { AI, TACKLE } from '../config';
import { angleBetween } from '../core/math';
import { giveBall, knockBallLoose } from './ball';
import { winsContest } from './dice';
import { isHoldingInHands, type Ball, type Player, type World } from './types';

/**
 * Two ways to win the ball:
 *
 *  - Standing tackle: a quick step in towards the ball (the player lunges
 *    at it by themselves, see world.ts). If it comes within reach you take
 *    it cleanly and the opponent is left flat-footed for a moment.
 *  - Slide tackle: a committed lunge in one direction. It covers far more
 *    ground and knocks the ball away rather than winning it, and you are on
 *    the floor until it finishes.
 */

export function startStandingTackle(player: Player): void {
  player.action = 'standingTackle';
  player.actionTime = 0;
}

/**
 * Launches a slide at the ball: not at where it is now, but at where it
 * will be by the time the slide gets there. No direction needs to be held.
 */
export function startSlideTackle(player: Player, ball: Ball): void {
  const offsetX = ball.pos.x - player.pos.x;
  const offsetY = ball.pos.y - player.pos.y;
  // Whoever has the ball carries it along with them.
  const ballVel = ball.owner ? ball.owner.vel : ball.vel;
  const travelTime = Math.hypot(offsetX, offsetY) / TACKLE.slideSpeed;
  const aimX = offsetX + ballVel.x * travelTime;
  const aimY = offsetY + ballVel.y * travelTime;
  if (aimX !== 0 || aimY !== 0) player.facing = Math.atan2(aimY, aimX);
  player.action = 'slideTackle';
  player.actionTime = 0;
  player.vel.x = Math.cos(player.facing) * TACKLE.slideSpeed;
  player.vel.y = Math.sin(player.facing) * TACKLE.slideSpeed;
}

/** Advances a tackle in progress and checks whether it has reached the ball. */
export function updateTackle(world: World, player: Player, dt: number): void {
  const { ball } = world;
  player.actionTime += dt;

  const live = world.phase === 'play';

  if (player.action === 'standingTackle') {
    // It can't connect in its very first moment: that is when a second key may still turn it into a slide.
    const begun = player.actionTime > TACKLE.chordWindow;
    const canWin = live && begun && player.actionTime <= TACKLE.standingWindow && ball.owner !== null;
    if (canWin && isWinnable(ball, player, TACKLE.standingReach)) {
      // In range: now it is the tackler's tackling against the dribbler's
      // dribbling. One roll per tackle, and the tackler wins a tie. From the
      // front or side the tackler has a big edge. From behind, where the
      // dribbler's body is in the way, it is an even contest.
      const owner = ball.owner!;
      const behind = isBehind(owner, player);
      const tackling = player.attributes.tackling * (behind ? 1 : TACKLE.fromFront);
      const dribbling = dribblingNowOf(ball, owner) * (behind ? 1 : TACKLE.facingDribbling);
      if (winsContest(tackling, dribbling, true)) {
        owner.stunTimer = TACKLE.stunTime;
        giveBall(world, player);
      } else {
        player.stunTimer = TACKLE.missStun;
      }
      player.action = 'none';
    } else if (player.actionTime >= TACKLE.standingDuration) {
      player.action = 'none';
    }
    return;
  }

  const stillLunging = live && player.actionTime < TACKLE.slideWindow;
  const alreadyConnected = ball.lastKicker === player && ball.pickupLock > 0;
  if (stillLunging && !alreadyConnected && isWinnable(ball, player, TACKLE.slideReach)) {
    // A loose ball is simply knocked away. Taking it off someone is a dice contest.
    const owner = ball.owner;
    if (!owner || winsContest(player.attributes.tackling, dribblingNowOf(ball, owner))) {
      if (owner) owner.stunTimer = TACKLE.stunTime;
      // The slider can't gather the ball again until they are back on their feet.
      const timeOnFloor = TACKLE.slideDuration - player.actionTime;
      knockBallLoose(ball, player, player.facing, TACKLE.slideKnockSpeed, timeOnFloor);
    } else {
      // Beaten: the rest of this slide can't win the ball.
      player.actionTime = TACKLE.slideWindow;
    }
  }
  if (player.actionTime >= TACKLE.slideDuration) player.action = 'none';
}

/**
 * The dribbling to defend the ball with: much less for someone standing
 * still on it, and less for someone sprinting.
 */
function dribblingNowOf(ball: Ball, owner: Player): number {
  const standingStill = ball.heldStillFor >= AI.dawdleTime;
  const share = standingStill ? TACKLE.standingStillDribbling : owner.sprinting ? TACKLE.sprintingDribbling : 1;
  return owner.attributes.dribbling * share;
}

/**
 * Is the tackler coming from behind the player on the ball, who has their
 * body in the way? Nobody can shield the ball while sprinting with it.
 */
function isBehind(owner: Player, tackler: Player): boolean {
  if (owner.sprinting) return false;
  const towardsTackler = Math.atan2(tackler.pos.y - owner.pos.y, tackler.pos.x - owner.pos.x);
  return angleBetween(owner.facing, towardsTackler) > TACKLE.behindArc;
}

/** Can `tackler` get at the ball: it is low, close, not only just received, and not a team-mate's or safely in a keeper's hands? */
function isWinnable(ball: Ball, tackler: Player, reach: number): boolean {
  if (ball.owner?.team === tackler.team) return false;
  if (isHoldingInHands(ball) || ball.pos.z > TACKLE.maxBallHeight) return false;
  // Nobody can nick it in the instant it arrives.
  if (ball.owner && ball.ownedFor < TACKLE.firstTouchGrace) return false;
  return Math.hypot(ball.pos.x - tackler.pos.x, ball.pos.y - tackler.pos.y) <= reach;
}
