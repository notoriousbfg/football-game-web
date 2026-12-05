import { CAREER } from '../config';
import { overallOf } from '../sim/attributes';
import { develop, growOlder } from './development';
import { refreshMarket } from './transfers';
import type { Career, CareerClub, CareerPlayer, Division, Fixture } from './types';

/**
 * A season: the fixture list, the results and the league table.
 *
 * Every club plays every other club twice, home and away, one match per
 * round. Your own match is played on the pitch (or skipped, if you would
 * rather); the rest of the round is decided by rolling dice weighted by how
 * good the two teams are.
 */

/**
 * A fixture list for this many clubs (an even number): every pairing once
 * in the first half of the season, and again the other way round in the second.
 *
 * It uses the "circle method" that real leagues use. Picture the clubs
 * sitting in two rows facing each other. Each round, everyone plays the
 * club opposite; then one club stays put and all the others move round one seat.
 */
export function makeFixtures(clubCount: number): Fixture[][] {
  const seats = Array.from({ length: clubCount }, (_, club) => club);
  const firstHalf: Fixture[][] = [];

  for (let round = 0; round < clubCount - 1; round++) {
    const fixtures: Fixture[] = [];
    for (let i = 0; i < clubCount / 2; i++) {
      const one = seats[i];
      const other = seats[clubCount - 1 - i];
      // Swapping sides every round shares out the home matches.
      const [home, away] = round % 2 === 0 ? [one, other] : [other, one];
      fixtures.push({ home, away, score: null });
    }
    firstHalf.push(fixtures);
    // Everyone but the first club moves round one seat.
    seats.splice(1, 0, seats.pop()!);
  }

  const secondHalf = firstHalf.map((fixtures) =>
    fixtures.map(({ home, away }): Fixture => ({ home: away, away: home, score: null })),
  );
  return [...firstHalf, ...secondHalf];
}

export function isSeasonOver(career: Career): boolean {
  return career.round >= career.fixtures.length;
}

/** Your match in the round about to be played, or null once the season is over. */
export function yourNextFixture(career: Career): Fixture | null {
  if (isSeasonOver(career)) return null;
  return career.fixtures[career.round].find(({ home, away }) => home === career.you || away === career.you)!;
}

/** How good a club's team is: the average rating of its starting eleven. */
export function ratingOf(club: CareerClub): number {
  const starters = club.squad.slice(0, 11);
  return Math.round(starters.reduce((sum, player) => sum + overallOf(player.attributes), 0) / starters.length);
}

/** May your next match be skipped for a quick result? Only so many in a row: then one has to be played. */
export function canSkip(career: Career): boolean {
  return career.skipped < CAREER.skipsInARow;
}

/** What happened in your own match, if you played it on the pitch. */
export interface YourMatch {
  yourGoals: number;
  theirGoals: number;
  /** Everyone of yours who got on to the pitch. */
  played: CareerPlayer[];
}

/**
 * Plays the next round. Pass what happened in your own match if you played
 * it on the pitch; leave it out and your match is decided by the dice too
 * (check canSkip first).
 * Afterwards every player in the division has trained (see development.ts).
 */
export function playRound(career: Career, yourMatch?: YourMatch): void {
  for (const fixture of career.fixtures[career.round]) {
    const yoursAtHome = fixture.home === career.you;
    if (yourMatch && (yoursAtHome || fixture.away === career.you)) {
      const { yourGoals, theirGoals } = yourMatch;
      fixture.score = yoursAtHome ? [yourGoals, theirGoals] : [theirGoals, yourGoals];
    } else {
      fixture.score = rollScore(career.clubs[fixture.home], career.clubs[fixture.away]);
    }
  }
  career.round++;
  career.skipped = yourMatch ? 0 : career.skipped + 1;
  refreshMarket(career);

  career.clubs.forEach((club, index) => {
    // In a match nobody watched, the starting eleven are taken to have played.
    const played = index === career.you && yourMatch ? yourMatch.played : club.squad.slice(0, 11);
    for (const player of club.squad) develop(player, played.includes(player));
  });
  // The other division's players train too, or its clubs would fall behind.
  for (const club of career.elsewhere) {
    club.squad.forEach((player, place) => develop(player, place < 11));
  }
}

/** A result for a match nobody plays: the better team, and the one at home, tend to score more. */
function rollScore(home: CareerClub, away: CareerClub): [number, number] {
  const edge = CAREER.goalsPerRatingPoint ** (ratingOf(home) - ratingOf(away));
  return [
    rollGoals(CAREER.goalsPerMatch * CAREER.homeAdvantage * edge),
    rollGoals(CAREER.goalsPerMatch / edge),
  ];
}

/**
 * How many goals a team gets when it would average `expected`. Goals come
 * at random moments, and counts of such things follow what is called a
 * Poisson distribution: this is the standard way of drawing a number from one.
 */
function rollGoals(expected: number): number {
  const limit = Math.exp(-expected);
  let goals = 0;
  for (let product = Math.random(); product > limit; product *= Math.random()) goals++;
  return goals;
}

/** One club's line in the league table. */
export interface TableRow {
  /** The club's place in Career.clubs. */
  club: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

/** The league table, top club first: by points, then goal difference, then goals scored. */
export function tableOf(career: Career): TableRow[] {
  const rows = career.clubs.map(
    (_, club): TableRow => ({ club, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }),
  );

  const count = (row: TableRow, scored: number, conceded: number) => {
    row.played++;
    row.goalsFor += scored;
    row.goalsAgainst += conceded;
    if (scored > conceded) row.won++;
    else if (scored === conceded) row.drawn++;
    else row.lost++;
    row.points = row.won * 3 + row.drawn;
  };
  for (const fixture of career.fixtures.flat()) {
    if (!fixture.score) continue;
    const [homeGoals, awayGoals] = fixture.score;
    count(rows[fixture.home], homeGoals, awayGoals);
    count(rows[fixture.away], awayGoals, homeGoals);
  }

  const difference = (row: TableRow) => row.goalsFor - row.goalsAgainst;
  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      difference(b) - difference(a) ||
      b.goalsFor - a.goalsFor ||
      career.clubs[a.club].name.localeCompare(career.clubs[b.club].name),
  );
}

/** How a finished season turned out for a club. */
export type Outcome = 'promoted' | 'relegated' | 'stayed';

/** What finishing in this place (1 for top) means in a division. */
export function outcomeOf(division: Division, place: number, clubs: number): Outcome {
  const { promoted, relegated } = CAREER.divisions[division];
  if (place <= promoted) return 'promoted';
  if (place > clubs - relegated) return 'relegated';
  return 'stayed';
}

/** The division a club in this one moves to if it is promoted or relegated. */
export function otherDivision(division: Division): Division {
  return division === 'leagueTwo' ? 'leagueOne' : 'leagueTwo';
}

/**
 * Starts the next season: clubs are promoted and relegated, everyone is a
 * year older and the fixtures are drawn up afresh. Call once the season is over.
 */
export function startNextSeason(career: Career): void {
  changeDivisions(career);
  for (const club of [...career.clubs, ...career.elsewhere]) {
    for (const player of club.squad) growOlder(player);
  }
  career.season++;
  career.fixtures = makeFixtures(career.clubs.length);
  career.round = 0;
}

/**
 * Promotion and relegation. The clubs that finished in your division's
 * promotion or relegation places change places with the same number of
 * clubs from the other division. That division's season wasn't played, so
 * which of its clubs move is decided by how good they are and some luck.
 * If your club is one of those moving, you are in the other division now.
 */
function changeDivisions(career: Career): void {
  const yours = career.clubs[career.you];
  const table = tableOf(career).map((row) => career.clubs[row.club]);
  const outcomes = table.map((_, index) => outcomeOf(career.division, index + 1, table.length));
  const leaving = table.filter((_, index) => outcomes[index] !== 'stayed');
  const goingUp = outcomes.includes('promoted');

  // From the other division: its weakest come down, or its strongest go up.
  const form = new Map(career.elsewhere.map((club) => [club, ratingOf(club) + Math.random() * FORM_LUCK]));
  const ranked = [...career.elsewhere].sort((a, b) => form.get(a)! - form.get(b)!);
  const arriving = goingUp ? ranked.slice(0, leaving.length) : ranked.slice(ranked.length - leaving.length);

  let here = [...career.clubs.filter((club) => !leaving.includes(club)), ...arriving];
  let there = [...career.elsewhere.filter((club) => !arriving.includes(club)), ...leaving];
  if (leaving.includes(yours)) {
    [here, there] = [there, here];
    career.division = otherDivision(career.division);
    if (goingUp) career.money += CAREER.promotionPrize;
  }
  career.clubs = here;
  career.elsewhere = there;
  career.you = here.indexOf(yours);
}

/** How many rating points luck can be worth to a club in a season nobody played. */
const FORM_LUCK = 8;
