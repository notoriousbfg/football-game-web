/**
 * Weighted dice: where skill meets luck.
 *
 * Whenever a player tries something that might not come off (a pass, a shot,
 * a tackle) they roll a six-sided die. A 6 is a perfect execution, a 1 is a
 * mess. The die is loaded by the relevant attribute:
 *
 *   attribute 0    favours low faces  (a 1 is six times as likely as a 6)
 *   attribute 50   a fair die
 *   attribute 100  favours high faces (a 6 is six times as likely as a 1)
 *
 * So a better player gets good rolls more often, but even a perfect
 * 100-rated player rolls a 1 about one time in twenty.
 */

export const FACES = 6;

/** Rolls the die for an attribute scored 0-100. Returns a face from 1 to 6. */
export function rollDie(attribute: number): number {
  const skill = Math.min(100, Math.max(0, attribute)) / 100;

  // Each face's weight slides from (7 - face) at skill 0 to (face) at skill 1.
  // Whatever the skill, the six weights add up to 21.
  let pick = Math.random() * 21;
  for (let face = 1; face < FACES; face++) {
    const weight = (FACES + 1 - face) * (1 - skill) + face * skill;
    if (pick < weight) return face;
    pick -= weight;
  }
  return FACES;
}

/**
 * A contest between two players, such as a tackler against a dribbler. Both
 * roll, and the higher roll wins. A tie goes to the player defending what
 * they have, unless `challengerWinsTies`.
 */
export function winsContest(challengerAttribute: number, defenderAttribute: number, challengerWinsTies = false): boolean {
  const challenger = rollDie(challengerAttribute);
  const defender = rollDie(defenderAttribute);
  return challenger > defender || (challengerWinsTies && challenger === defender);
}

/**
 * Turns a roll into how far off a kick is. `errors` lists the largest
 * possible error for each face, worst roll first (see DICE in config.ts).
 * The result is somewhere between half and all of that, to either side.
 */
export function kickError(face: number, errors: readonly number[]): number {
  const size = errors[face - 1] * (0.5 + Math.random() * 0.5);
  return Math.random() < 0.5 ? -size : size;
}
