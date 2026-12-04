/**
 * The poses a player can be drawn in.
 *
 * A player is a jointed figure seen from the side, facing right: hips, a
 * torso, a head, and two arms and two legs that each bend in the middle.
 * A pose is just the angle of each of those parts, in degrees, so a new
 * animation is a new list of numbers and no new drawing code (see figure.ts
 * for how a pose is painted).
 *
 * Limbs are measured from hanging straight down: 0 is down, 90 points
 * straight ahead, -90 straight behind, 180 straight up. The torso and head
 * are measured from upright: positive leans forward.
 */

/** Upper part then lower part: upper arm and forearm, or thigh and shin. */
export type Limb = [number, number];

export interface Pose {
  torso: number;
  head: number;
  /** The arm and leg nearer the camera, and the ones on the far side of the body. */
  nearArm: Limb;
  farArm: Limb;
  nearLeg: Limb;
  farLeg: Limb;
  /** How far off the grass the lowest part of the body is, in pixels. Most poses stand on it. */
  lift?: number;
  /** Shifts the whole figure forwards (or back, if negative) so a stretched-out pose stays centred. */
  shift?: number;
  /** Toes pointed in line with the shin, as when diving, instead of flat on the ground. */
  pointedToes?: boolean;
  /**
   * A pose stretched out along the ground or through the air only makes
   * sense from the side, so it is never drawn from straight behind or in front.
   */
  sideOnOnly?: boolean;
}

const TURN = Math.PI * 2;

/** Frames in one cycle of running: a stride with each leg. */
export const RUN_FRAMES = 8;

const mix = (slow: number, fast: number, effort: number) => slow + (fast - slow) * effort;

/**
 * One frame of running at an `effort` from 0 (a gentle jog) to 1 (flat
 * out). Each leg swings like a pendulum and folds at the knee while it is
 * coming forward; the arms swing against the legs. The harder the running,
 * the longer the stride, the higher the heels and the more the body leans.
 */
function runPose(frame: number, effort: number): Pose {
  const phase = (frame / RUN_FRAMES) * TURN;
  const leg = (at: number): Limb => {
    const thigh = mix(4, 12, effort) + mix(20, 48, effort) * Math.sin(at);
    const knee = mix(8, 16, effort) + mix(34, 84, effort) * Math.max(0, Math.cos(at));
    return [thigh, thigh - knee];
  };
  const arm = (at: number): Limb => {
    const upper = -mix(14, 34, effort) * Math.sin(at);
    return [upper, upper + mix(24, 48, effort)];
  };
  // Both feet are off the ground for a moment as the legs pass their widest.
  const lift = effort > 0.3 && Math.abs(Math.sin(phase)) > 0.9 ? 1 : 0;
  return {
    torso: mix(5, 17, effort),
    head: mix(3, 10, effort),
    nearLeg: leg(phase),
    farLeg: leg(phase + Math.PI),
    nearArm: arm(phase),
    farArm: arm(phase + Math.PI),
    lift,
  };
}

/** A full cycle of running at one effort. */
function runCycle(effort: number): Pose[] {
  return Array.from({ length: RUN_FRAMES }, (_, frame) => runPose(frame, effort));
}

const IDLE: Pose = {
  torso: 3,
  head: 0,
  nearArm: [10, 22],
  farArm: [-10, 4],
  nearLeg: [7, -1],
  farLeg: [-7, -13],
};

/** Winding up a kick: the kicking leg drawn back, arms out for balance. */
const WIND_UP: Pose = {
  torso: 10,
  head: 6,
  nearArm: [32, 58],
  farArm: [-40, -20],
  nearLeg: [-38, -105],
  farLeg: [12, 0],
};

/** The moment of the kick, */
const KICK: Pose = {
  torso: -4,
  head: 4,
  nearArm: [-45, -15],
  farArm: [36, 70],
  nearLeg: [42, 30],
  farLeg: [-10, -22],
};

/** and the leg carrying on through after it. */
const FOLLOW_THROUGH: Pose = {
  torso: -14,
  head: -4,
  nearArm: [-60, -30],
  farArm: [44, 80],
  nearLeg: [82, 70],
  farLeg: [-14, -30],
  lift: 1,
};

/** A standing tackle: a long step in with one leg, weight on the bent back leg. */
const TACKLE: Pose = {
  torso: 24,
  head: 14,
  nearArm: [-55, -25],
  farArm: [45, 80],
  nearLeg: [64, 58],
  farLeg: [-28, -80],
  sideOnOnly: true,
};

/** A slide tackle: sitting back on the grass, leading leg out along it, a hand down behind. */
const SLIDE: Pose = {
  torso: -52,
  head: -28,
  nearArm: [-65, -105],
  farArm: [35, 70],
  nearLeg: [86, 88],
  farLeg: [128, 30],
  shift: -5,
  sideOnOnly: true,
};

/** Going up for a header: back arched, heels up behind, */
const HEADER_RISE: Pose = {
  torso: -14,
  head: -18,
  nearArm: [-65, -25],
  farArm: [50, 92],
  nearLeg: [12, -52],
  farLeg: [-8, -74],
};

/** then the body snapping forward through the ball. */
const HEADER_HIT: Pose = {
  torso: 16,
  head: 28,
  nearArm: [-85, -55],
  farArm: [-55, -25],
  nearLeg: [28, -30],
  farLeg: [6, -58],
};

/**
 * A goalkeeper at full stretch in the air: body almost level and rising
 * towards the hands, both arms out past the head, legs trailing.
 */
const DIVE: Pose = {
  torso: 68,
  head: 90,
  nearArm: [118, 116],
  farArm: [106, 104],
  nearLeg: [-94, -106],
  farLeg: [-116, -140],
  lift: 13,
  shift: -6,
  pointedToes: true,
  sideOnOnly: true,
};

/** A goalkeeper stretched out along the grass: a low dive, or just landed. */
const LANDED: Pose = {
  torso: 86,
  head: 62,
  nearArm: [108, 104],
  farArm: [90, 90],
  nearLeg: [-88, -92],
  farLeg: [-94, -102],
  shift: -6,
  pointedToes: true,
  sideOnOnly: true,
};

/** A goalkeeper jumping to take a high ball: both hands above the head. */
const REACH: Pose = {
  torso: 2,
  head: -10,
  nearArm: [150, 172],
  farArm: [138, 160],
  nearLeg: [8, -18],
  farLeg: [-6, -34],
};

/** Every pose, in the order of FRAME below. */
export const POSES: Pose[] = [
  IDLE,
  ...runCycle(0),
  ...runCycle(0.55),
  ...runCycle(1),
  WIND_UP,
  KICK,
  FOLLOW_THROUGH,
  TACKLE,
  SLIDE,
  HEADER_RISE,
  HEADER_HIT,
  DIVE,
  LANDED,
  REACH,
];

/**
 * Index into POSES, and so into a player's sprites. `jog`, `run` and
 * `sprint` are each the first of RUN_FRAMES frames.
 */
export const FRAME = {
  idle: 0,
  jog: 1,
  run: 1 + RUN_FRAMES,
  sprint: 1 + RUN_FRAMES * 2,
  windUp: 1 + RUN_FRAMES * 3,
  kick: 2 + RUN_FRAMES * 3,
  followThrough: 3 + RUN_FRAMES * 3,
  tackle: 4 + RUN_FRAMES * 3,
  slide: 5 + RUN_FRAMES * 3,
  headerRise: 6 + RUN_FRAMES * 3,
  headerHit: 7 + RUN_FRAMES * 3,
  dive: 8 + RUN_FRAMES * 3,
  landed: 9 + RUN_FRAMES * 3,
  reach: 10 + RUN_FRAMES * 3,
} as const;
