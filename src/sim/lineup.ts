import { overallOf, type SquadPlayer } from './attributes';
import { FORMATIONS, type FormationName } from './formations';
import type { Player, TeamId, World } from './types';

/**
 * Changing the team during a match: substitutions, swapping two players'
 * places, and switching formation.
 *
 * A Player object is a place on the pitch (a goalkeeper, or a slot in the
 * formation) plus whoever is filling it. So a substitution doesn't add or
 * remove anything: it changes who is filling the place.
 */

/** Puts a squad member into a place on the pitch, fresh. */
export function wear(player: Player, profile: SquadPlayer): void {
  player.profile = profile;
  player.number = profile.number;
  player.name = profile.name;
  player.look = profile.look;
  player.attributes = profile.attributes;
  player.overall = overallOf(profile.attributes);
  player.star = profile.star === true;
  player.fitness = 1;
  player.energy = 1;
  player.exhausted = false;
}

/** Has the match not kicked off yet? Until it has, the team sheet can be changed freely. */
export function isBeforeKickOff(world: World): boolean {
  return world.time === 0;
}

/**
 * Brings a substitute on for a player. Returns false if it isn't allowed:
 * no substitutions left, or that substitute isn't on the bench.
 *
 * Before kick-off this is just picking the team: it doesn't use up a
 * substitution, and the player left out goes onto the bench.
 */
export function substitute(world: World, off: Player, on: SquadPlayer): boolean {
  const state = world.teams[off.team];
  const place = state.bench.indexOf(on);
  if (place === -1) return false;

  if (isBeforeKickOff(world)) {
    state.bench[place] = off.profile;
  } else {
    if (state.subsLeft <= 0) return false;
    state.bench.splice(place, 1);
    state.subbedOff.push(off.profile);
    state.subsLeft--;
  }
  wear(off, on);
  return true;
}

/** Two outfield players trade places in the formation. Goalkeepers stay in goal. */
export function swapPlaces(a: Player, b: Player): boolean {
  if (!a.slot || !b.slot || a.team !== b.team) return false;
  [a.slot, b.slot] = [b.slot, a.slot];
  return true;
}

/**
 * Switches formation. Formations list their slots in the same order, back
 * to front and left to right, so each player takes the slot with the same
 * number as the one they had.
 */
export function changeFormation(world: World, team: TeamId, name: FormationName): void {
  const state = world.teams[team];
  const before = state.formation;
  const after = FORMATIONS[name];

  for (const player of world.players) {
    if (player.team !== team || !player.slot) continue;
    player.slot = after[before.indexOf(player.slot)];
    player.settled = false;
  }
  state.formation = after;
  state.formationName = name;
}
