import { ATTRIBUTE_EFFECTS, BALL, FATIGUE, FITNESS, PLAYER, SPRINT } from '../config';
import { lerp } from '../core/math';
import squads from '../data/squads.json';
import type { FormationName } from './formations';
import type { StyleName } from './tactics';
import type { Player } from './types';

/**
 * What makes one player different from another. Each attribute is scored
 * from 0 to 100. The squads live in data/squads.json.
 *
 * This file is the only place that turns those scores into game numbers
 * (metres per second, seconds of sprint and so on). The ranges they map
 * onto are in ATTRIBUTE_EFFECTS in config.ts. Attributes that decide whether
 * something comes off, rather than how fast or far, are used as weights for
 * dice rolls instead (see dice.ts).
 */
export interface Attributes {
  /** How fast they run. */
  speed: number;
  /** How long they can sprint, and how quickly they recover. */
  physical: number;
  /** Shooting is broken down further: see Shooting below. */
  shooting: Shooting;
  /** Passing is broken down further: see Passing below. */
  passing: Passing;
  /** How often their tackles win the ball. */
  tackling: number;
  /** How well they cut out an opponent's pass. */
  interceptions: number;
  /** How sharply they turn with the ball, how fast they carry it, and how well they ride tackles. */
  dribbling: number;
  /** How often they spot the chance to make an attacking run. */
  vision: number;
}

/** The parts of passing, each scored 0-100. */
export interface Passing {
  /** How close to where they aimed a ground pass goes. */
  accuracy: number;
  /** How firmly they hit it. A quicker pass is harder to cut out. */
  power: number;
  /** How well they judge the direction and length of a lob or long ball. */
  long: number;
  /** The same, for a cross into the penalty area. */
  crossing: number;
}

/** The parts of shooting, each scored 0-100. */
export interface Shooting {
  /** How close to where they aimed the shot goes. */
  accuracy: number;
  /** How hard they hit it. */
  power: number;
  /** How much they can bend the ball round the keeper. */
  curve: number;
}

/**
 * What a player looks like. Each value is the name of an option listed in
 * render/palette.ts (for example skin "tan", hairStyle "afro", boots "red").
 */
export interface Appearance {
  skin: string;
  hair: string;
  hairStyle: string;
  boots: string;
}

/** One player in data/squads.json. */
export interface SquadPlayer {
  /** A label for people reading the file. Where they actually play comes from their place in the list. */
  position: string;
  /** Shirt number. */
  number: number;
  name: string;
  look: Appearance;
  /** The team's stand-out players are marked with a star on the pitch. */
  star?: boolean;
  attributes: Attributes;
}

/** The divisions, in the order the team picker shows them. */
export const LEAGUES = {
  premier: 'PREMIER LEAGUE',
  championship: 'CHAMPIONSHIP',
  /** Real clubs, but their players are made up. */
  leagueOne: 'LEAGUE ONE',
  leagueTwo: 'LEAGUE TWO',
} as const;
export type League = keyof typeof LEAGUES;

/**
 * A club's team for a match. `players` is the starting eleven: the
 * goalkeeper first, then one player for each slot of `formation`, in the
 * order the slots are listed in formations.ts.
 *
 * The clubs in data/squads.json are these, and so are the clubs of a career
 * (see career/matchDay.ts), which is how a career's players get on to the pitch.
 */
export interface Squad {
  /** A name for the club that no other club has. Its kit is filed under this (see render/palette.ts). */
  id: string;
  name: string;
  /** Three-letter name for the scoreboard. */
  short: string;
  /** The formation they start in: a name from formations.ts. */
  formation: FormationName;
  /** How they play: a name from tactics.ts. */
  style: StyleName;
  players: SquadPlayer[];
  /** The substitutes. */
  bench: SquadPlayer[];
}

/** One club in data/squads.json: a squad, and the division it plays in (a key of LEAGUES). */
export interface LeagueSquad extends Squad {
  league: League;
}

export type ClubId = keyof typeof squads;

/** JSON can't promise that a formation or style name is a real one, so the type is stated here. */
const SQUADS = squads as Record<ClubId, Omit<LeagueSquad, 'id'>>;

export const CLUB_IDS = Object.keys(SQUADS) as ClubId[];

/** A club from data/squads.json. Its id is the name it is listed under there. */
export function squadOf(club: ClubId): LeagueSquad {
  return { ...SQUADS[club], id: club };
}

/** The whole-number average of a list of scores. */
function average(scores: number[]): number {
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

/** A player's passing as a single score: the average of its parts. */
export function passingOf(attributes: Attributes): number {
  return average(Object.values(attributes.passing));
}

/** A player's shooting as a single score: the average of its parts. */
export function shootingOf(attributes: Attributes): number {
  return average(Object.values(attributes.shooting));
}

/** A player's rating: the average of their eight attributes, as a whole number. */
export function overallOf(attributes: Attributes): number {
  const { passing: _passing, shooting: _shooting, ...rest } = attributes;
  return average([...Object.values(rest), passingOf(attributes), shootingOf(attributes)]);
}

/** Maps a 0-100 score onto a range: `range[0]` at 0, `range[1]` at 100. */
function scaled(score: number, range: readonly [number, number]): number {
  return lerp(range[0], range[1], score / 100);
}

/** How much of their fresh top speed a player still has at their current fitness. */
function legsLeft(player: Player): number {
  return lerp(FITNESS.speedWhenSpent, 1, player.fitness);
}

/** Top speed without the ball, in metres per second. */
export function runSpeedOf(player: Player): number {
  return PLAYER.runSpeed * scaled(player.attributes.speed, ATTRIBUTE_EFFECTS.runSpeed) * legsLeft(player);
}

/** Top speed with the ball: a share of running speed that depends on dribbling. */
export function dribbleSpeedOf(player: Player): number {
  return runSpeedOf(player) * scaled(player.attributes.dribbling, ATTRIBUTE_EFFECTS.dribbleSpeed);
}

/** How sharply they can change direction with the ball, as a multiple of normal acceleration. */
export function dribbleAgilityOf(player: Player): number {
  return scaled(player.attributes.dribbling, ATTRIBUTE_EFFECTS.dribbleAgility);
}

/** Top speed while sprinting. With the ball it also depends on dribbling. */
export function sprintSpeedOf(player: Player, hasBall: boolean): number {
  const speed =
    SPRINT.speed * scaled(player.attributes.speed, ATTRIBUTE_EFFECTS.sprintSpeed) * legsLeft(player);
  if (!hasBall) return speed;
  return speed * SPRINT.withBall * scaled(player.attributes.dribbling, ATTRIBUTE_EFFECTS.dribbleSpeed);
}

/**
 * How sharply a player without the ball can change direction right now, as
 * a multiple of normal acceleration. Anyone going faster than their normal
 * running speed has momentum: they turn and stop much more slowly, whether
 * they are still sprinting or have only just eased off.
 */
export function agilityOf(player: Player): number {
  const atSprintPace = Math.hypot(player.vel.x, player.vel.y) > runSpeedOf(player);
  return atSprintPace ? SPRINT.agility : 1;
}

/** Seconds of sprinting in a full energy bar. */
export function sprintDurationOf(player: Player): number {
  return scaled(player.attributes.physical, ATTRIBUTE_EFFECTS.sprintDuration);
}

/** Seconds for an empty energy bar to refill. */
export function sprintRecoveryOf(player: Player): number {
  const fresh = SPRINT.recoveryTime * scaled(player.attributes.physical, ATTRIBUTE_EFFECTS.sprintRecovery);
  // A tired player gets their breath back more slowly.
  return fresh / lerp(FITNESS.recoveryWhenSpent, 1, player.fitness);
}

/** Share of fitness lost per second of play, before any sprinting. */
export function fitnessDrainOf(player: Player): number {
  return (FITNESS.drainPerMinute / 60) * scaled(player.attributes.physical, ATTRIBUTE_EFFECTS.fitnessDrain);
}

/**
 * The shooting accuracy to roll the dice with right now. A player who has just
 * sprinted the length of the pitch, or is worn out late in the match, shoots
 * worse than their attribute says.
 */
export function shootingNowOf(player: Player): number {
  const breath = lerp(FATIGUE.shootingOutOfBreath, 1, player.energy);
  const legs = lerp(FATIGUE.shootingWhenSpent, 1, player.fitness);
  return player.attributes.shooting.accuracy * breath * legs;
}

/** Multiplier on the speed of their passes. */
export function passPaceOf(player: Player): number {
  return scaled(player.attributes.passing.power, ATTRIBUTE_EFFECTS.passPace);
}

/** Multiplier on the speed of their shots. Less when they are out of breath. */
export function shotPowerOf(player: Player): number {
  const breath = lerp(FATIGUE.shotPowerOutOfBreath, 1, player.energy);
  return scaled(player.attributes.shooting.power, ATTRIBUTE_EFFECTS.shotPower) * breath;
}

/** The furthest off line, in radians, that being out of breath can drag a shot. */
export function wildShotAngleOf(player: Player): number {
  return FATIGUE.wildShotAngle * (1 - player.energy);
}

/** How far wide of its target they can start a shot and still bend it back in, in radians. */
export function shotCurveOf(player: Player): number {
  return scaled(player.attributes.shooting.curve, ATTRIBUTE_EFFECTS.shotCurve);
}

/** How close an opponent's pass must come for them to cut it out, in metres. */
export function interceptReachOf(player: Player): number {
  return BALL.controlRadius * scaled(player.attributes.interceptions, ATTRIBUTE_EFFECTS.interceptReach);
}

/** The chance (0-1) that they spot each opportunity to make an attacking run. */
export function runChanceOf(player: Player): number {
  return scaled(player.attributes.vision, ATTRIBUTE_EFFECTS.runChance);
}
