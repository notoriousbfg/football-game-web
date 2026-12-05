export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 extends Vec2 {
  z: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Blends from `a` to `b` as `t` goes from 0 to 1. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Frame-rate independent smoothing: moves `current` towards `target`,
 * closing a fixed share of the remaining gap per second.
 */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Normalises an angle into the range -PI..PI. */
export function wrapAngle(angle: number): number {
  // An angle that isn't a real number (from a division by zero, say) would never come into range.
  if (!Number.isFinite(angle)) return 0;
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle < -Math.PI) angle += 2 * Math.PI;
  return angle;
}

/** The unsigned angle between two directions, 0..PI. */
export function angleBetween(a: number, b: number): number {
  return Math.abs(wrapAngle(a - b));
}

/** Rotates `current` towards `target` by at most `maxStep`, taking the short way round. */
export function turnTowards(current: number, target: number, maxStep: number): number {
  const difference = wrapAngle(target - current);
  if (Math.abs(difference) <= maxStep) return target;
  return wrapAngle(current + Math.sign(difference) * maxStep);
}

/** Small deterministic random generator, so generated art looks the same on every load. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
