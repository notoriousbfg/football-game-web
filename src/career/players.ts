import { CAREER } from '../config';
import { clamp } from '../core/math';
import { overallOf, type Appearance, type Attributes } from '../sim/attributes';
import { NAMES } from './names';
import type { CareerPlayer } from './types';

/**
 * Making players, and judging what they are worth.
 *
 * A player is made from three things: the position they play, the rating
 * they should come out at, and their age. The position gives the shape of
 * their attributes (a striker shoots better than he tackles), age bends
 * that shape (the young are quick, the old are wise), and then every
 * attribute is moved up or down together until the rating is right.
 */

/**
 * The typical player in each position: the averages of everyone who plays
 * there in data/squads.json. In order: speed, physical, tackling,
 * interceptions, dribbling, vision, then passing (accuracy, power, long,
 * crossing) and shooting (accuracy, power, curve).
 */
const SHAPES: Record<string, number[]> = {
  GK: [43, 58, 23, 56, 14, 47, 50, 57, 54, 14, 14, 37, 10],
  FB: [72, 64, 60, 58, 47, 53, 59, 54, 51, 70, 36, 47, 38],
  CB: [59, 79, 70, 67, 27, 48, 58, 58, 55, 25, 25, 49, 17],
  DM: [63, 76, 73, 73, 50, 66, 70, 63, 62, 48, 46, 57, 43],
  CM: [64, 66, 59, 61, 63, 71, 71, 63, 63, 55, 55, 62, 52],
  AM: [68, 61, 42, 48, 71, 76, 74, 65, 63, 68, 67, 70, 72],
  W: [86, 62, 33, 40, 80, 66, 62, 59, 53, 66, 68, 73, 67],
  ST: [74, 78, 34, 41, 66, 63, 58, 58, 47, 43, 81, 78, 58],
};

/** Positions that share a shape, and can stand in for each other. */
const GROUPS: Record<string, keyof typeof SHAPES> = {
  LB: 'FB',
  RB: 'FB',
  LWB: 'FB',
  RWB: 'FB',
  LW: 'W',
  RW: 'W',
  LM: 'W',
  RM: 'W',
};

/** The kind of player a position calls for: 'LB' and 'RB' are both 'FB', for example. */
export function groupOf(position: string): string {
  return GROUPS[position] ?? position;
}

/** Where each attribute is in a shape's list. */
const SPEED = 0;
const PHYSICAL = 1;
const VISION = 5;
const PASS_ACCURACY = 6;
const PASS_LONG = 8;

const LOWEST = 5;
const HIGHEST = 99;
/** Each attribute is nudged by up to this much either way, so no two players are alike. */
const VARIETY = 5;

export interface PlayerBrief {
  position: string;
  number: number;
  /** The rating they should come out at (see overallOf). */
  rating: number;
  age: number;
  /** Left out, a name and a look are made up. */
  name?: string;
  look?: Appearance;
  /** True for a real player from data/knownPlayers.json. */
  known?: boolean;
}

export function makePlayer(brief: PlayerBrief): CareerPlayer {
  const { position, number, rating, age } = brief;
  const scores = [...SHAPES[groupOf(position)]];

  // Age: pace goes, craft comes.
  const yearsPastPeak = clamp(age - CAREER.peakAge, -8, 9);
  for (const pace of [SPEED, PHYSICAL]) scores[pace] -= yearsPastPeak * CAREER.paceLostPerYear;
  for (const craft of [VISION, PASS_ACCURACY, PASS_LONG]) scores[craft] += yearsPastPeak * CAREER.craftGainedPerYear;

  for (let i = 0; i < scores.length; i++) scores[i] += (Math.random() * 2 - 1) * VARIETY;

  // Move everything together until the rating is right. A few goes are
  // needed, because scores that hit the top or bottom stop moving.
  let attributes = attributesFrom(scores);
  for (let attempt = 0; attempt < 6 && overallOf(attributes) !== rating; attempt++) {
    const short = rating - overallOf(attributes);
    for (let i = 0; i < scores.length; i++) scores[i] += short;
    attributes = attributesFrom(scores);
  }

  return {
    position,
    number,
    name: brief.name ?? pick(NAMES),
    look: brief.look ?? randomLook(age),
    attributes,
    age,
    potential: potentialOf(rating, age),
    known: brief.known === true,
    training: 'balanced',
    progress: 0,
    wear: 0,
    seasonStart: overallOf(attributes),
  };
}

function attributesFrom(scores: number[]): Attributes {
  const [speed, physical, tackling, interceptions, dribbling, vision, accuracy, power, long, crossing, shot, shotPower, curve] =
    scores.map((score) => Math.round(clamp(score, LOWEST, HIGHEST)));
  return {
    speed,
    physical,
    tackling,
    interceptions,
    dribbling,
    vision,
    passing: { accuracy, power, long, crossing },
    shooting: { accuracy: shot, power: shotPower, curve },
  };
}

/** How good they could become: the younger, the more growth they may have in them. Some have little. */
function potentialOf(rating: number, age: number): number {
  const [youngest] = CAREER.ages;
  const youth = clamp((CAREER.grownBy - age) / (CAREER.grownBy - youngest), 0, 1);
  const growth = CAREER.mostGrowth * youth * (0.3 + 0.7 * Math.random());
  return Math.min(HIGHEST, rating + Math.round(growth));
}

/**
 * What a player would sell for, in pounds: more for a higher rating, more
 * for growth still to come, and less with age (see CAREER in config.ts).
 */
export function valueOf(player: CareerPlayer): number {
  const rating = overallOf(player.attributes);
  const counted = rating + Math.max(0, player.potential - rating) / 2;
  const [, forAge] = CAREER.valueByAge.find(([upTo]) => player.age <= upTo)!;
  const value = CAREER.baseValue * CAREER.valuePerPoint ** (counted - CAREER.valueAtRating) * forAge;
  // To two figures: £184,000 rather than £183,762.
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / unit) * unit;
}

function randomLook(age: number): Appearance {
  const skin = pick(['light', 'light', 'fair', 'fair', 'tan', 'brown', 'brown', 'dark']);
  const fairHaired = skin === 'light' || skin === 'fair';
  let hair = fairHaired ? pick(['brown', 'brown', 'darkBrown', 'blond', 'ginger', 'black']) : 'black';
  let hairStyle = pick(['short', 'short', 'short', 'short', 'long', 'afro', 'mohawk', 'bald']);
  if (hairStyle === 'afro' && fairHaired) hairStyle = 'short';
  // The years show.
  if (age >= 32 && Math.random() < 0.4) {
    if (Math.random() < 0.5) hairStyle = 'bald';
    else hair = 'grey';
  }
  const boots = pick(['black', 'black', 'black', 'white', 'white', 'red', 'blue', 'yellow', 'orange', 'green']);
  return { skin, hair, hairStyle, boots };
}

export function pick<T>(options: readonly T[]): T {
  return options[Math.floor(Math.random() * options.length)];
}
