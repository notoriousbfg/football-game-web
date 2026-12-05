import type { ClubColours } from '../career/types';
import kits from '../data/kits.json';
import type { TeamId } from '../sim/types';

/** Every colour used by the renderer. A muted, slightly dusty 16-bit palette. */

export const COLOURS = {
  backdrop: '#12161c',
  track: '#9a6648',
  /** Each mown stripe is a dithered mix of two of these three greens. */
  grassLight: '#4b8040',
  grassMid: '#427538',
  grassDark: '#396a32',
  /** Laid across the stripes to give a faint chequered mowing pattern. */
  grassBand: 'rgba(18, 40, 16, 0.10)',
  line: '#d9dfcf',
  /** The seating before its seats and supporters are drawn on (see crowd.ts), */
  stand: '#4a2a2c',
  /** the seats, the concrete steps they stand on, and the stairways between blocks of them, */
  seat: '#96302f',
  seatShade: '#6a2223',
  terrace: '#3d3a3e',
  terraceShade: '#28262b',
  stairs: '#6b6e72',
  /** and what the supporters who aren't in the home colours are wearing, and their hair. */
  /** The parts of a stand that aren't seats, */
  standWall: '#262a33',
  /** its roof seen from above (the match view) and from underneath (the replay), */
  roofTop: '#aeb2b6',
  roofUnderside: '#3b3f49',
  /** and the white band along the roof's front edge. */
  roofFascia: '#dfe1dc',
  /** Outside the ground: tarmac, and the trees of the park. */
  outside: '#1d2127',
  trees: '#1f3524',
  treesLight: '#2b4a2e',
  crowd: ['#8b8f9c', '#7d3f3a', '#3b4f80', '#8c7c40', '#93786a', '#5b4538', '#4a7284', '#191c26', '#c9c6ba'],
  crowdHair: ['#161616', '#3a2a1c', '#6b4a2c', '#b8975a', '#8e9096'],
  endBoard: '#2e3654',
  boardLip: 'rgba(0, 0, 0, 0.35)',
  boardText: '#e6e2d6',
  goalFrame: '#e8e8e2',
  /** A diving keeper's gloves. */
  glove: '#e4e2d4',
  gloveShade: '#b9b7aa',
  goalFrameShade: '#a9adb3',
  net: 'rgba(235, 238, 230, 0.36)',
  netFill: 'rgba(235, 238, 230, 0.06)',
  shadow: 'rgba(8, 24, 8, 0.36)',
  marker: '#e8c84a',
  passTarget: 'rgba(240, 240, 230, 0.45)',
  chargeBack: '#1a1e22',
  chargeFill: '#e8c84a',
  chargeFull: '#d8603a',
  star: '#f2d24a',
  aimArrow: 'rgba(225, 235, 200, 0.4)',
  /** Shadows in the goal replay's view. */
  shotShadow: 'rgba(10, 20, 12, 0.32)',
  /** The trail behind the ball in the goal replay. */
  shotTrail: 'rgba(240, 240, 230, 0.3)',
  // Offside replay: the darkened offside area, the defenders' line and the attacker's line.
  offsideShade: 'rgba(8, 12, 20, 0.38)',
  offsideLine: '#4a7de0',
  offsideAttacker: '#e0483c',
  energy: '#7fc8d8',
  energyEmpty: '#a05048',
  outline: [20, 30, 22] as [number, number, number],
  eye: '#1c1a1a',
  minimapGrass: '#1f3a22',
  minimapBall: '#101010',
  ball: '#eeeee6',
  ballShade: '#b9b9ae',
  ballPatch: '#3a3a3a',
} as const;

/**
 * Advertising boards. Some are invented brands and some are nods to
 * football: nicknames and famous moves. They are shuffled every match.
 */
export const BOARDS = [
  { text: 'NOVA', colour: '#2c3f86' },
  { text: 'GOLDEN BALLS', colour: '#b57a30' },
  { text: 'KESTREL', colour: '#8f3030' },
  { text: 'EL FENOMENO', colour: '#2d6b62' },
  { text: 'ZEPHYR COLA', colour: '#cfcbbd', textColour: '#22242a' },
  { text: 'PANENKA', colour: '#1f2126' },
  { text: 'CRUYFF TURN', colour: '#b5552e' },
  { text: 'ORBIT', colour: '#2d6b62' },
  { text: 'DER BOMBER', colour: '#8f3030' },
  { text: 'CAPTAIN MARVEL', colour: '#2c3f86' },
  { text: 'PIXEL AIR', colour: '#cfcbbd', textColour: '#22242a' },
  { text: 'SUPER PIPPO', colour: '#1f2126' },
  { text: 'THE KAISER', colour: '#b57a30' },
] as const;

/** Base colours only: lighter and darker shades are worked out from these. */
export interface Kit {
  shirt: string;
  /** Colour of vertical stripes on the shirt, if it has them. */
  stripes?: string;
  shorts: string;
  socks: string;
  /** Collar, sock tops and the stripe on the shorts. */
  trim: string;
  /** Shirt number. */
  number: string;
}

/** What a club wears: the outfield players' kit and the goalkeeper's. */
export interface ClubKits {
  outfield: Kit;
  keeper: Kit;
}

/**
 * Each club's home colours, filed under its squad's id. The clubs of
 * data/squads.json have theirs in data/kits.json, under the same names.
 * A career's clubs add theirs with addKits before a match.
 */
export const KITS: Record<string, ClubKits> = { ...kits };

export function addKits(club: string, clubKits: ClubKits): void {
  KITS[club] = clubKits;
}

const KEEPER_GREEN: Kit = { shirt: '#4f9a5c', shorts: '#2f6a3c', socks: '#4f9a5c', trim: '#1e1e22', number: '#f0ece0' };
const KEEPER_YELLOW: Kit = { shirt: '#d8b23a', shorts: '#1e1e22', socks: '#d8b23a', trim: '#1e1e22', number: '#1e1e22' };
const LIGHT = '#f0ece0';
const DARK = '#1e1e22';

/**
 * Makes up full kits from a club's colours: socks to match the shirt, trim
 * to match the shorts, numbers in whichever of light and dark shows up
 * better, and a keeper in green (or yellow, if the shirts are green).
 */
export function kitsFrom(colours: ClubColours): ClubKits {
  const { shirt, stripes, shorts } = colours;
  const number = colourDistance(shirt, LIGHT) > colourDistance(shirt, DARK) ? LIGHT : DARK;
  const outfield: Kit = { shirt, shorts, socks: shirt, trim: shorts, number };
  if (stripes) outfield.stripes = stripes;
  const keeper = colourDistance(shirt, KEEPER_GREEN.shirt) < KIT_CLASH ? KEEPER_YELLOW : KEEPER_GREEN;
  return { outfield, keeper };
}

/** Worn by the away team when its own shirts are too like the home team's. */
const CHANGE_KITS: Kit[] = [
  { shirt: '#e6e4dc', shorts: '#e6e4dc', socks: '#e6e4dc', trim: '#24345a', number: '#24345a' },
  { shirt: '#24345a', shorts: '#24345a', socks: '#24345a', trim: '#d8b23a', number: '#d8b23a' },
  { shirt: '#d8b23a', shorts: '#1e1e22', socks: '#d8b23a', trim: '#1e1e22', number: '#1e1e22' },
];

/** Shirts closer in colour than this are too hard to tell apart (see colourDistance). */
const KIT_CLASH = 80;

/**
 * The kits for a match. The home team always wears its own. The away team
 * does too unless the shirts clash, in which case it changes into whichever
 * change kit is least like the home shirt.
 */
export function matchKits(home: string, away: string): Record<TeamId, ClubKits> {
  const homeShirt = KITS[home].outfield;
  const awayShirt = KITS[away].outfield;
  if (shirtDistance(homeShirt, awayShirt) >= KIT_CLASH) return { home: KITS[home], away: KITS[away] };

  let change = CHANGE_KITS[0];
  for (const kit of CHANGE_KITS) {
    if (shirtDistance(homeShirt, kit) > shirtDistance(homeShirt, change)) change = kit;
  }
  return { home: KITS[home], away: { outfield: change, keeper: KITS[away].keeper } };
}

/** How different two shirts look. A striped shirt is judged by whichever of its colours is closer. */
function shirtDistance(a: Kit, b: Kit): number {
  const coloursOf = (kit: Kit) => (kit.stripes ? [kit.shirt, kit.stripes] : [kit.shirt]);
  let closest = Infinity;
  for (const one of coloursOf(a)) {
    for (const other of coloursOf(b)) closest = Math.min(closest, colourDistance(one, other));
  }
  return closest;
}

/** How different two '#rrggbb' colours are: 0 for identical, about 440 for black against white. */
export function colourDistance(a: string, b: string): number {
  const channel = (colour: string, offset: number) => parseInt(colour.slice(offset, offset + 2), 16);
  return Math.hypot(...[1, 3, 5].map((offset) => channel(a, offset) - channel(b, offset)));
}

/**
 * The options a player's appearance in data/squads.json can name. To add a
 * new skin tone, hair colour or boot colour, add a line here. Hair styles
 * are drawn in sprites.ts.
 */
export const SKIN_TONES: Record<string, string> = {
  light: '#e2b894',
  fair: '#dba882',
  tan: '#b9825a',
  brown: '#84583c',
  dark: '#5e3d2a',
};

export const HAIR_COLOURS: Record<string, string> = {
  black: '#161616',
  darkBrown: '#3a2a1c',
  brown: '#6a4a2c',
  blond: '#c8a850',
  ginger: '#b05a28',
  grey: '#9a9a96',
};

export const BOOT_COLOURS: Record<string, string> = {
  black: '#1c1c1c',
  white: '#e4e4dc',
  red: '#b83a32',
  blue: '#3a5aa8',
  yellow: '#d8c040',
  orange: '#d87a30',
  green: '#4a9a58',
};

export const HAIR_STYLES = ['short', 'bald', 'afro', 'long', 'mohawk'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
