import type { SquadPlayer } from '../sim/attributes';
import type { FormationName } from '../sim/formations';
import type { StyleName } from '../sim/tactics';

/**
 * A career: you are the manager of a new club, starting in League Two.
 *
 * Everything about a career is in one `Career` object made only of plain
 * data (numbers, text, lists), so it can be saved as it is: in the browser
 * for now (see storage.ts), on a server later. The files in this folder are
 * the rules that change it; like src/sim they know nothing about the screen.
 */
export interface Career {
  /** Which layout of this data the save was written in, so old saves can be recognised. */
  version: 4;
  /** The division you are in. */
  division: Division;
  /** Every club in your division. Other parts of the career refer to a club by its place in this list. */
  clubs: CareerClub[];
  /**
   * The clubs of the other division. Their matches aren't played: they are
   * here to change places with promoted and relegated clubs (see season.ts).
   */
  elsewhere: CareerClub[];
  /** Which of `clubs` is yours. */
  you: number;
  /** 1 for your first season, 2 for your second, and so on. */
  season: number;
  /** The season's matches: one list of fixtures for each round. */
  fixtures: Fixture[][];
  /** The round to be played next. Equal to the number of rounds once the season is over. */
  round: number;
  /** How many of your matches in a row have been skipped for a quick result (see CAREER.skipsInARow). */
  skipped: number;
  /** Pounds you have to spend on players. */
  money: number;
  /** Players who can be bought (see transfers.ts). */
  market: CareerPlayer[];
}

/** A division a career can be played in: a key of CAREER.divisions in config.ts. */
export type Division = 'leagueTwo' | 'leagueOne';

export interface CareerClub {
  name: string;
  /** Three-letter name for the scoreboard. */
  short: string;
  colours: ClubColours;
  formation: FormationName;
  style: StyleName;
  /**
   * Everyone at the club. The first eleven start: the goalkeeper, then a
   * player for each slot of the formation in order (as in data/squads.json).
   * The rest are the substitutes.
   */
  squad: CareerPlayer[];
}

/** A club's colours in their simplest form. A whole kit is made up from them (see kitsFrom in render/palette.ts). */
export interface ClubColours {
  shirt: string;
  /** Colour of vertical stripes on the shirt, if it has them. */
  stripes?: string;
  shorts: string;
}

/** A player as the match knows them, plus what matters over a career. */
export interface CareerPlayer extends SquadPlayer {
  age: number;
  /** The rating they could reach with the right training and enough matches. */
  potential: number;
  /** True for a real, well-known player (from data/knownPlayers.json); false for one made up for this career. */
  known: boolean;
  /** What they are working on in training: where their improvement goes (see development.ts). */
  training: TrainingFocus;
  /** Training points earned but not yet turned into an attribute point. Always less than one. */
  progress: number;
  /** The same for age: decline building up towards the loss of a point of speed or stamina. */
  wear: number;
  /** Their rating when the season began, to show how far they have come since. */
  seasonStart: number;
}

/** The training plans a player can be put on. What each one works on is in development.ts. */
export type TrainingFocus = 'balanced' | 'fitness' | 'defending' | 'passing' | 'attacking';

/** One match of the season. `home` and `away` are places in Career.clubs. */
export interface Fixture {
  home: number;
  away: number;
  /** Goals for the home and the away club, once it has been played. */
  score: [home: number, away: number] | null;
}
