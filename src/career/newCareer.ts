import { CAREER } from '../config';
import { lerp } from '../core/math';
import knownPlayers from '../data/knownPlayers.json';
import leagueOne from '../data/leagueOne.json';
import leagueTwo from '../data/leagueTwo.json';
import { overallOf, type Appearance } from '../sim/attributes';
import { FORMATIONS, type FormationName } from '../sim/formations';
import { STYLES, type StyleName } from '../sim/tactics';
import { NAMES } from './names';
import { groupOf, makePlayer, pick } from './players';
import { makeFixtures } from './season';
import { makeMarket } from './transfers';
import type { Career, CareerClub, CareerPlayer, ClubColours, Division } from './types';

/** What you decide about your club when you start a career. */
export interface ClubChoices {
  name: string;
  short: string;
  colours: ClubColours;
  formation: FormationName;
  style: StyleName;
}

/** A real player in data/knownPlayers.json. Their attributes are made up from position, rating and age. */
interface KnownPlayer {
  name: string;
  position: string;
  /** The year they were born. */
  born: number;
  rating: number;
  look: Appearance;
}

/** The substitutes every club has, after its starting eleven. */
const BENCH = ['GK', 'CB', 'RB', 'CM', 'AM', 'LW', 'ST'];
/** How many of each club's best players are marked as its stars. */
const STARS = 2;

/** A real club as it is listed in data/leagueOne.json and data/leagueTwo.json. */
type ListedClub = Omit<CareerClub, 'formation' | 'style' | 'squad'>;
const LISTED: Record<Division, ListedClub[]> = { leagueOne, leagueTwo };

/**
 * Starts a career: your new club, with unknown players and one real star,
 * takes the place of one of the League Two clubs.
 */
export function createCareer(choices: ClubChoices): Career {
  const yours: CareerClub = { ...choices, squad: makeSquad(choices.formation, CAREER.yourRating) };
  signKnownPlayers(yours.squad);
  markStars(yours.squad);

  // Yours is first in the list. Which real club makes way is down to chance.
  const clubs = [yours, ...shuffle(makeClubs('leagueTwo')).slice(1)];

  return {
    version: 4,
    division: 'leagueTwo',
    clubs,
    elsewhere: makeClubs('leagueOne'),
    you: 0,
    season: 1,
    fixtures: makeFixtures(clubs.length),
    round: 0,
    skipped: 0,
    money: CAREER.startingMoney,
    market: makeMarket(),
  };
}

/** The real clubs of a division, each with a made-up squad as good as that division's clubs are. */
export function makeClubs(division: Division): CareerClub[] {
  const [weakest, strongest] = CAREER.divisions[division].clubRating;
  return LISTED[division].map((club): CareerClub => {
    const formation = pick(Object.keys(FORMATIONS) as FormationName[]);
    const style = pick(Object.keys(STYLES) as StyleName[]);
    const squad = makeSquad(formation, lerp(weakest, strongest, Math.random()));
    markStars(squad);
    return { ...club, formation, style, squad };
  });
}

/** A squad of unknown players for this formation, whose ratings average about `rating`. */
function makeSquad(formation: FormationName, rating: number): CareerPlayer[] {
  const positions = ['GK', ...FORMATIONS[formation].map((slot) => slot.name), ...BENCH];
  const [youngest, oldest] = CAREER.ages;
  // Shuffled, so that no two players at a club share a name.
  const names = shuffle(NAMES);
  return positions.map((position, index) =>
    makePlayer({
      name: names[index],
      position,
      number: index + 1,
      rating: Math.round(rating + (Math.random() * 2 - 1) * CAREER.ratingSpread),
      // The average of two rolls: most players are in their twenties.
      age: Math.round(lerp(youngest, oldest, (Math.random() + Math.random()) / 2)),
    }),
  );
}

/**
 * Brings real players into your squad (just the one star, unless
 * CAREER.knownPlayers says more). Each takes the place, and the shirt, of
 * an unknown player of the same kind: a starter if there is one.
 */
function signKnownPlayers(squad: CareerPlayer[]): void {
  let signed = 0;
  for (const known of shuffle(knownPlayers as KnownPlayer[])) {
    if (signed === CAREER.knownPlayers) break;
    const group = groupOf(known.position);
    // One well-known goalkeeper is plenty.
    if (group === 'GK' && squad.some((player) => player.known && player.position === 'GK')) continue;

    const place = squad.findIndex((player) => !player.known && groupOf(player.position) === group);
    if (place === -1) continue;
    const { position, number } = squad[place];
    const age = CAREER.firstYear - known.born;
    squad[place] = makePlayer({ position, number, rating: known.rating, age, name: known.name, look: known.look, known: true });
    signed++;
  }
}

/** Your real players are your stars. A club without any has its best two instead. */
function markStars(squad: CareerPlayer[]): void {
  const known = squad.filter((player) => player.known);
  if (known.length > 0) {
    for (const player of known) player.star = true;
    return;
  }
  const best = [...squad].sort((a, b) => overallOf(b.attributes) - overallOf(a.attributes)).slice(0, STARS);
  for (const player of best) player.star = true;
}

/** A copy of a list in a random order. */
function shuffle<T>(list: readonly T[]): T[] {
  const shuffled = [...list];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
