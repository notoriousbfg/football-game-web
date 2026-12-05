import { ATTRIBUTE_EFFECTS, BALL, CONTACT, DICE, KICK } from '../config';
import { passPaceOf, shootingNowOf, shotCurveOf, shotPowerOf, wildShotAngleOf } from './attributes';
import { kickBall } from './ball';
import { kickError, rollDie } from './dice';
import { lerp } from '../core/math';
import type { Ball, Player } from './types';

/**
 * The physics of each kind of kick. Who to aim at is decided elsewhere.
 *
 * This is also where a kick stops being a perfect plan and becomes what the
 * player actually manages: every kick rolls a die weighted by the kicker's
 * passing or shooting, and a poor roll sends it off line or at the wrong
 * strength.
 */

/**
 * A mis-hit: a kick that isn't just a bit off but struck badly, so that it
 * goes slowly and somewhere else. It can only happen on the die's worst
 * face, and then only some of the time (see CONTACT.mishitChance).
 * Returns null for a kick struck properly.
 */
function mishit(roll: number): { pace: number; swerve: number } | null {
  if (roll > 1 || Math.random() >= CONTACT.mishitChance) return null;
  const [least, most] = CONTACT.mishitPace;
  return {
    /** The share of its intended pace it goes at. */
    pace: lerp(least, most, Math.random()),
    /** How far off line it goes, in radians, on top of the usual error. */
    swerve: (Math.random() * 2 - 1) * CONTACT.mishitSwerve,
  };
}

/** Speed a ground pass needs to cover `distance` against friction and still arrive moving. */
export function passSpeedToReach(distance: number): number {
  return Math.sqrt(KICK.passArrivalSpeed ** 2 + 2 * BALL.rollingFriction * distance);
}

export function groundKick(ball: Ball, kicker: Player, angle: number, speed: number): void {
  const roll = rollDie(kicker.attributes.passing.accuracy);
  const scuffed = mishit(roll);
  const actualAngle = angle + kickError(roll, DICE.passAngle) + (scuffed?.swerve ?? 0);
  const actualSpeed = speed * passPaceOf(kicker) * (1 + kickError(roll, DICE.passPower)) * (scuffed?.pace ?? 1);
  kickBall(ball, kicker, Math.cos(actualAngle) * actualSpeed, Math.sin(actualAngle) * actualSpeed, 0);
}

/**
 * A lofted kick that first lands about `distance` away. A cross into the box
 * is the same kick, judged on the kicker's crossing instead of their long passing.
 */
export function lobKick(
  ball: Ball,
  kicker: Player,
  angle: number,
  distance: number,
  isCross = false,
  loft: number = isCross ? KICK.crossAngle : KICK.lobAngle,
): void {
  const { passing } = kicker.attributes;
  const roll = rollDie(isCross ? passing.crossing : passing.long);
  // A mis-hit lob is one that isn't got under: it comes up short and off line.
  const scuffed = mishit(roll);
  const actualAngle = angle + kickError(roll, DICE.lobAngle) + (scuffed?.swerve ?? 0);
  const actualDistance = distance * (1 + kickError(roll, DICE.lobDistance)) * (scuffed?.pace ?? 1);

  // Projectile range formula, solved for the launch speed that carries that far.
  const carry = actualDistance * KICK.lobShortfall;
  const speed = Math.sqrt((carry * BALL.gravity) / Math.sin(2 * loft));
  const forward = speed * Math.cos(loft);
  const upward = speed * Math.sin(loft);
  kickBall(ball, kicker, Math.cos(actualAngle) * forward, Math.sin(actualAngle) * forward, upward);
}

/**
 * A shot aimed at a point in the goal, hit with curl if the kicker has it,
 * and lifted to arrive at a height that goes up with power.
 * The ball sets off wide of the target, on the side away from the middle of
 * the goal, and bends back in to arrive where it was aimed.
 */
export function shotAtGoal(
  ball: Ball,
  kicker: Player,
  targetX: number,
  targetY: number,
  power: number,
): void {
  const offsetX = targetX - ball.pos.x;
  const offsetY = targetY - ball.pos.y;
  const straight = Math.atan2(offsetY, offsetX);

  // Which way is "wide": towards the nearer post, or a coin toss for a shot down the middle.
  const outside = targetY !== 0 ? Math.sign(targetY) : Math.random() < 0.5 ? -1 : 1;
  // Turning anticlockwise moves a shot towards +y when travelling in +x, and the opposite in -x.
  const startWide = shotCurveOf(kicker) * outside * Math.sign(offsetX);

  // A mis-hit shot goes wherever it goes: no curl, and no aiming for a height.
  if (!drivenKick(ball, kicker, straight + startWide, power)) return;

  // Over the flight the ball must turn back by twice the angle it started wide by.
  const groundSpeed = Math.hypot(ball.vel.x, ball.vel.y);
  const flightTime = Math.hypot(offsetX, offsetY) / groundSpeed;
  ball.spin = (-2 * startWide) / flightTime;

  // Lift: the upward speed that has the ball at the wanted height when it
  // reaches the goal, from the projectile equation. More power aims higher.
  const height = lerp(KICK.shotHeight[0], KICK.shotHeight[1], power);
  const lift = height / flightTime + (BALL.gravity * flightTime) / 2;
  const roll = rollDie(shotAccuracyOf(kicker, power));
  const mishit = groundSpeed * kickError(roll, DICE.shotLift);
  ball.vel.z = Math.max(0, Math.min(lift, groundSpeed * KICK.maxShotLift) + mishit);
}

/**
 * The shooting accuracy a player has for a shot of this power (0 to 1): what
 * tiredness leaves them (see shootingNowOf), less the control that hitting it
 * hard costs. Better shooters lose less of it.
 */
export function shotAccuracyOf(kicker: Player, power: number): number {
  const keptAtFullPower = lerp(
    ATTRIBUTE_EFFECTS.fullPowerControl[0],
    ATTRIBUTE_EFFECTS.fullPowerControl[1],
    kicker.attributes.shooting.accuracy / 100,
  );
  return shootingNowOf(kicker) * lerp(1, keptAtFullPower, power);
}

/**
 * A straight shot. `power`, from 0 to 1, sets its pace and how much it rises.
 * Returns false if it was mis-hit: scuffed along the ground or sliced up
 * into the air, slowly, and off line.
 */
export function drivenKick(ball: Ball, kicker: Player, angle: number, power: number): boolean {
  const speed = lerp(KICK.minShotSpeed, KICK.maxShotSpeed, power);
  const loft = lerp(KICK.minShotLoft, KICK.maxShotLoft, power);

  const roll = rollDie(shotAccuracyOf(kicker, power));
  // Two errors add up: the dice, and a wild swing if the kicker is out of breath.
  const wild = (Math.random() * 2 - 1) * wildShotAngleOf(kicker);
  const scuffed = mishit(roll);
  const actualAngle = angle + kickError(roll, DICE.shotAngle) + wild + (scuffed?.swerve ?? 0);
  const actualSpeed = speed * shotPowerOf(kicker) * (scuffed?.pace ?? 1);
  // Topped (no lift at all) or got right under (three times the lift), or anything between.
  const actualLoft = scuffed ? loft * 3 * Math.random() : loft;
  kickBall(
    ball,
    kicker,
    Math.cos(actualAngle) * actualSpeed,
    Math.sin(actualAngle) * actualSpeed,
    actualSpeed * actualLoft,
  );
  ball.isShot = true;
  return scuffed === null;
}
