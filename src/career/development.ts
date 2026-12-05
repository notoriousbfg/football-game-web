import { CAREER } from '../config';
import { clamp, lerp } from '../core/math';
import { overallOf, passingOf, shootingOf, type Attributes } from '../sim/attributes';
import { pick } from './players';
import type { CareerPlayer, TrainingFocus } from './types';

/**
 * How players change over a career: training makes them better, and age
 * eventually makes them slower.
 *
 * Training works on a points system. After every round a player earns a
 * fraction of a training point: more if they are young, more if they
 * played in the match. Each whole point raises one attribute by one, and
 * their training plan decides which attributes are in line for it. They
 * stop improving when their rating reaches their potential.
 */

/** The eight attributes that make up a rating. Passing and shooting are each several scores (see attributes.ts). */
type Trained = keyof Attributes;

/** The training plans: what each is called on screen, and which attributes it works on. */
export const TRAINING: Record<TrainingFocus, { label: string; works: Trained[] }> = {
  balanced: {
    label: 'BALANCED',
    works: ['speed', 'physical', 'tackling', 'interceptions', 'dribbling', 'vision', 'passing', 'shooting'],
  },
  fitness: { label: 'FITNESS', works: ['speed', 'physical'] },
  defending: { label: 'DEFENDING', works: ['tackling', 'interceptions'] },
  passing: { label: 'PASSING', works: ['passing', 'vision'] },
  attacking: { label: 'ATTACKING', works: ['shooting', 'dribbling'] },
};

const HIGHEST = 99;

/** One round's worth of training and ageing for a player. `played` is whether they got on in the match. */
export function develop(player: CareerPlayer, played: boolean): void {
  if (overallOf(player.attributes) < player.potential) {
    player.progress += learningRateOf(player.age) * (played ? 1 : CAREER.withoutAMatch);
    while (player.progress >= 1) {
      player.progress -= 1;
      const working = stillToGain(player, TRAINING[player.training].works);
      // Everything on the plan is as high as it can go: the rest of his game gets the benefit.
      const others = working.length > 0 ? working : stillToGain(player, TRAINING.balanced.works);
      if (others.length > 0) change(player.attributes, pick(others), 1);
    }
  }

  const yearsPast = Math.min(player.age, CAREER.steepestDeclineAt) - CAREER.declineFrom;
  if (yearsPast > 0) {
    player.wear += yearsPast * CAREER.declinePerYearPast;
    while (player.wear >= 1) {
      player.wear -= 1;
      const fading = pick(['speed', 'physical'] as const);
      if (player.attributes[fading] > CAREER.declineFloor) player.attributes[fading]--;
    }
  }
}

/** Which of these attributes the player can still raise in training (see CAREER.specialistLimit). */
function stillToGain(player: CareerPlayer, works: Trained[]): Trained[] {
  const limit = Math.min(HIGHEST, player.potential + CAREER.specialistLimit);
  return works.filter((which) => scoreOf(player.attributes, which) < limit);
}

function scoreOf(attributes: Attributes, which: Trained): number {
  if (which === 'passing') return passingOf(attributes);
  if (which === 'shooting') return shootingOf(attributes);
  return attributes[which];
}

/** Training points a player of this age earns for a round they played in. */
export function learningRateOf(age: number): number {
  const { fastLearnerAge, slowLearnerAge } = CAREER;
  const aged = clamp((age - fastLearnerAge) / (slowLearnerAge - fastLearnerAge), 0, 1);
  return CAREER.pointsPerRound * lerp(1, CAREER.slowLearner, aged);
}

/**
 * Raises one attribute by `by`. Passing and shooting are made of parts,
 * and all the parts go up together.
 */
function change(attributes: Attributes, which: Trained, by: number): void {
  const moved = (score: number) => Math.min(HIGHEST, score + by);
  if (which === 'passing' || which === 'shooting') {
    const parts = attributes[which] as unknown as Record<string, number>;
    for (const part of Object.keys(parts)) parts[part] = moved(parts[part]);
  } else {
    attributes[which] = moved(attributes[which]);
  }
}

/**
 * A new season: a year older. Past the age where decline sets in, a player
 * is as good as he will ever be again, so his potential comes down to
 * where he is now.
 */
export function growOlder(player: CareerPlayer): void {
  player.age++;
  const rating = overallOf(player.attributes);
  if (player.age > CAREER.declineFrom) player.potential = Math.min(player.potential, rating);
  player.seasonStart = rating;
}
