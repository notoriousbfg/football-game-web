import type { Squad } from '../sim/attributes';
import type { TeamId, World } from '../sim/types';
import type { Career, CareerPlayer } from './types';

/**
 * Gets a career club ready for the pitch: the match (src/sim) plays between
 * two Squads, so this hands over a club's players in that form.
 */
export function squadFor(career: Career, club: number): Squad {
  const { name, short, formation, style, squad } = career.clubs[club];
  return {
    id: clubIdOf(club),
    name,
    short,
    formation,
    style,
    players: squad.slice(0, 11),
    bench: squad.slice(11),
  };
}

/** The id a career club's squad goes by. The match files its kit under this. */
export function clubIdOf(club: number): string {
  return `career-${club}`;
}

/**
 * Remembers the team you sent out: call at kick-off. Your squad is put in
 * the order you picked (the eleven who start, in their places, then the
 * substitutes) along with the formation, so the next match starts from the
 * same line-up.
 *
 * This works because the match is handed the career's own player records
 * (see squadFor), so each place on the pitch can be traced back to one.
 */
export function keepLineUp(career: Career, world: World, team: TeamId): void {
  const club = career.clubs[career.you];
  const state = world.teams[team];
  // The keeper has no slot, so comes out first; the rest follow in the formation's order.
  const starters = world.players
    .filter((player) => player.team === team)
    .sort((a, b) => placeOf(state.formation, a.slot) - placeOf(state.formation, b.slot))
    .map((player) => player.profile as CareerPlayer);

  club.squad = [...starters, ...(state.bench as CareerPlayer[])];
  club.formation = state.formationName;
}

function placeOf<T>(formation: T[], slot: T | null): number {
  return slot ? formation.indexOf(slot) : -1;
}

/** Everyone on a team who got on to the pitch: call at full time. */
export function whoPlayed(world: World, team: TeamId): CareerPlayer[] {
  const finished = world.players.filter((player) => player.team === team).map((player) => player.profile);
  return [...finished, ...world.teams[team].subbedOff] as CareerPlayer[];
}
