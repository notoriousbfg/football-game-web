import type { SquadPlayer } from '../sim/attributes';

/**
 * Running styles.
 *
 * Everyone runs with the same cycle (see `run` in pose.ts), but no two
 * people carry themselves quite the same. A style is a handful of numbers
 * that bend that cycle: how the arms are held and how hard they pump, how
 * upright the body is, how high the knees come.
 *
 * Each player gets one of the named styles below, then a little variation
 * of their own on top, so even two "upright" runners differ. Which they get
 * is worked out from their name, so a player always runs the same way, in
 * every match, without anything having to be saved.
 *
 * To add a style, add an entry to STYLES.
 */
export interface RunningStyle {
  /** How far the arms swing: 1 is normal. */
  armSwing: number;
  /** Added to the bend of the elbows, in radians: + is tighter, − is longer, looser arms. */
  elbows: number;
  /** How far the elbows are held out from the body, in radians. */
  armsOut: number;
  /** Added to the forward lean, in radians: − is more upright. */
  lean: number;
  /** How high the knees and heels come: 1 is normal. */
  kneeLift: number;
  /** How much the body rises and falls with each stride: 1 is normal. */
  bounce: number;
  /** How much the shoulders turn with each stride: 1 is normal. */
  twist: number;
  /** The head held up (−) or down (+), in radians. */
  head: number;
}

const STYLES: Record<string, RunningStyle> = {
  /** Textbook. */
  classic: { armSwing: 1, elbows: 0, armsOut: 0.14, lean: 0, kneeLift: 1, bounce: 1, twist: 1, head: 0 },
  /** Tall and straight-backed, like a sprinter: high knees, arms pumping close to the body. */
  upright: { armSwing: 1.15, elbows: 0.15, armsOut: 0.08, lean: -0.12, kneeLift: 1.2, bounce: 1.1, twist: 0.7, head: -0.08 },
  /** Head down and driving forward, low to the ground. */
  driving: { armSwing: 1.2, elbows: 0.1, armsOut: 0.18, lean: 0.14, kneeLift: 0.9, bounce: 0.7, twist: 1.2, head: 0.12 },
  /** Long loose strides, arms low and relaxed. */
  loping: { armSwing: 0.75, elbows: -0.55, armsOut: 0.16, lean: -0.04, kneeLift: 0.85, bounce: 1.35, twist: 0.9, head: -0.05 },
  /** Short and busy: elbows tucked up tight, quick little arm movements. */
  scuttling: { armSwing: 0.6, elbows: 0.4, armsOut: 0.1, lean: 0.05, kneeLift: 0.8, bounce: 0.6, twist: 0.6, head: 0 },
  /** Shoulders hunched, elbows wide, taking up space. */
  bullish: { armSwing: 0.9, elbows: 0.05, armsOut: 0.42, lean: 0.1, kneeLift: 0.95, bounce: 0.9, twist: 1.5, head: 0.08 },
  /** Arms flailing wide and high, all effort. */
  windmill: { armSwing: 1.4, elbows: -0.3, armsOut: 0.34, lean: 0.02, kneeLift: 1.1, bounce: 1.2, twist: 1.3, head: -0.1 },
};
const NAMES = Object.keys(STYLES);

/** How much a player's own style may differ from the named one they were given: each number by up to this share. */
const OWN_VARIATION = 0.2;

/** The style this player runs with. */
export function runningStyleOf(player: SquadPlayer): RunningStyle {
  const random = randomFrom(player.name);
  const style = { ...STYLES[NAMES[Math.floor(random() * NAMES.length)]] };
  for (const key of Object.keys(style) as (keyof RunningStyle)[]) {
    const vary = 1 + (random() * 2 - 1) * OWN_VARIATION;
    // The numbers that are "1 is normal" are scaled; the angles are scaled and nudged.
    style[key] = style[key] * vary + (isAngle(key) ? (random() * 2 - 1) * 0.04 : 0);
  }
  return style;
}

function isAngle(key: keyof RunningStyle): boolean {
  return key === 'elbows' || key === 'armsOut' || key === 'lean' || key === 'head';
}

/**
 * A stream of numbers between 0 and 1 that looks random but is always the
 * same for the same text. The text is first boiled down to one number (a
 * "hash"), which then seeds a simple random-number recipe.
 */
export function randomFrom(text: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  return () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9;
    seed ^= seed >>> 13;
    return ((seed >>> 0) % 100000) / 100000;
  };
}
