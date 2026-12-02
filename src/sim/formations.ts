/**
 * A formation is ten outfield slots (the keeper is always in goal).
 *
 * Slots are written from the team's own point of view, so the same
 * formation works whichever way the team is attacking:
 *   depth  0 = the back line ... 1 = the front line
 *   side  -1 = near touchline ... +1 = far touchline
 *
 * `role` decides how the player joins in when the team attacks (see
 * attack.ts). Who fills each slot, and their shirt number, comes from
 * data/squads.json: its players are listed in the same order as the slots.
 *
 * Every formation lists its slots in a similar order (defence left to right,
 * then midfield, then attack), because changing formation mid-match moves
 * each player to the slot with the same number (see lineup.ts).
 */
export type SlotRole = 'fullBack' | 'centreBack' | 'midfielder' | 'winger' | 'striker';

export interface Slot {
  name: string;
  role: SlotRole;
  depth: number;
  side: number;
}

export type FormationName = keyof typeof FORMATIONS;

export const FORMATIONS = {
  '433': [
    { name: 'LB', role: 'fullBack', depth: 0.08, side: 0.78 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.26 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.26 },
    { name: 'RB', role: 'fullBack', depth: 0.08, side: -0.78 },
    { name: 'CM', role: 'midfielder', depth: 0.52, side: 0.48 },
    { name: 'DM', role: 'midfielder', depth: 0.4, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.52, side: -0.48 },
    { name: 'LW', role: 'winger', depth: 0.92, side: 0.72 },
    { name: 'ST', role: 'striker', depth: 1, side: 0 },
    { name: 'RW', role: 'winger', depth: 0.92, side: -0.72 },
  ],
  '4213': [
    { name: 'LB', role: 'fullBack', depth: 0.08, side: 0.78 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.26 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.26 },
    { name: 'RB', role: 'fullBack', depth: 0.08, side: -0.78 },
    { name: 'DM', role: 'midfielder', depth: 0.38, side: 0.28 },
    { name: 'DM', role: 'midfielder', depth: 0.38, side: -0.28 },
    { name: 'AM', role: 'midfielder', depth: 0.68, side: 0 },
    { name: 'LW', role: 'winger', depth: 0.92, side: 0.72 },
    { name: 'ST', role: 'striker', depth: 1, side: 0 },
    { name: 'RW', role: 'winger', depth: 0.92, side: -0.72 },
  ],
  '442': [
    { name: 'LB', role: 'fullBack', depth: 0.06, side: 0.78 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.26 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.26 },
    { name: 'RB', role: 'fullBack', depth: 0.06, side: -0.78 },
    { name: 'CM', role: 'midfielder', depth: 0.48, side: 0.24 },
    { name: 'CM', role: 'midfielder', depth: 0.48, side: -0.24 },
    { name: 'RM', role: 'winger', depth: 0.55, side: -0.78 },
    { name: 'LM', role: 'winger', depth: 0.55, side: 0.78 },
    { name: 'ST', role: 'striker', depth: 1, side: 0.22 },
    { name: 'ST', role: 'striker', depth: 1, side: -0.22 },
  ],
} satisfies Record<string, Slot[]>;
