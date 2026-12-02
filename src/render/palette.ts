import type { ClubId } from '../sim/attributes';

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
  stand: '#23283a',
  standStep: 'rgba(0, 0, 0, 0.25)',
  crowd: ['#8b8f9c', '#7d3f3a', '#3b4f80', '#8c7c40', '#93786a', '#5b4538', '#4a7284', '#191c26'],
  endBoard: '#2e3654',
  boardLip: 'rgba(0, 0, 0, 0.35)',
  boardText: '#e6e2d6',
  goalFrame: '#e8e8e2',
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

/** Each club's colours: what the outfield players wear, and the goalkeeper. */
export const KITS: Record<ClubId, { outfield: Kit; keeper: Kit }> = {
  bournemouth: {
    // Red and black stripes.
    outfield: { shirt: '#b8322e', stripes: '#1e1e22', shorts: '#1e1e22', socks: '#1e1e22', trim: '#b8322e', number: '#f0ece0' },
    keeper: { shirt: '#4f9a5c', shorts: '#2f6a3c', socks: '#4f9a5c', trim: '#1e1e22', number: '#f0ece0' },
  },
  newcastle: {
    // Black and white stripes.
    outfield: { shirt: '#e6e4dc', stripes: '#1e1e22', shorts: '#1e1e22', socks: '#1e1e22', trim: '#e6e4dc', number: '#d8a83a' },
    keeper: { shirt: '#d8b23a', shorts: '#d8b23a', socks: '#d8b23a', trim: '#1e1e22', number: '#1e1e22' },
  },
  southampton: {
    // Red and white stripes.
    outfield: { shirt: '#c23a34', stripes: '#e6e4dc', shorts: '#1e1e22', socks: '#e6e4dc', trim: '#e6e4dc', number: '#1e1e22' },
    keeper: { shirt: '#3f6fae', shorts: '#2c4f80', socks: '#3f6fae', trim: '#1e1e22', number: '#f0ece0' },
  },
};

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
