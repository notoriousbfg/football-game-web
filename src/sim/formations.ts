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
  // The formations below have three centre-backs. The third takes the place
  // the holding midfielder has in a back four, and the full-backs become
  // wing-backs. In 3-5-2 and 3-4-3 the wing-backs start high up the pitch;
  // in 5-3-2 and 5-4-1 they sit level with the defence, making a back five.
  '352': [
    { name: 'LWB', role: 'fullBack', depth: 0.34, side: 0.82 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.38 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.38 },
    { name: 'RWB', role: 'fullBack', depth: 0.34, side: -0.82 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: 0.32 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: -0.32 },
    { name: 'AM', role: 'midfielder', depth: 0.7, side: 0 },
    { name: 'ST', role: 'striker', depth: 1, side: 0.22 },
    { name: 'ST', role: 'striker', depth: 1, side: -0.22 },
  ],
  '343': [
    { name: 'LWB', role: 'fullBack', depth: 0.38, side: 0.82 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.38 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.38 },
    { name: 'RWB', role: 'fullBack', depth: 0.38, side: -0.82 },
    { name: 'CM', role: 'midfielder', depth: 0.48, side: 0.24 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.48, side: -0.24 },
    { name: 'LW', role: 'winger', depth: 0.92, side: 0.6 },
    { name: 'ST', role: 'striker', depth: 1, side: 0 },
    { name: 'RW', role: 'winger', depth: 0.92, side: -0.6 },
  ],
  '532': [
    { name: 'LWB', role: 'fullBack', depth: 0.14, side: 0.82 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.38 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.38 },
    { name: 'RWB', role: 'fullBack', depth: 0.14, side: -0.82 },
    { name: 'CM', role: 'midfielder', depth: 0.52, side: 0.42 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.52, side: -0.42 },
    { name: 'DM', role: 'midfielder', depth: 0.42, side: 0 },
    { name: 'ST', role: 'striker', depth: 1, side: 0.22 },
    { name: 'ST', role: 'striker', depth: 1, side: -0.22 },
  ],
  '541': [
    { name: 'LWB', role: 'fullBack', depth: 0.12, side: 0.82 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.38 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.38 },
    { name: 'RWB', role: 'fullBack', depth: 0.12, side: -0.82 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: 0.24 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: -0.24 },
    { name: 'LM', role: 'winger', depth: 0.58, side: 0.76 },
    { name: 'ST', role: 'striker', depth: 1, side: 0 },
    { name: 'RM', role: 'winger', depth: 0.58, side: -0.76 },
  ],
  '4141': [
    { name: 'LB', role: 'fullBack', depth: 0.06, side: 0.78 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.26 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.26 },
    { name: 'RB', role: 'fullBack', depth: 0.06, side: -0.78 },
    { name: 'CM', role: 'midfielder', depth: 0.58, side: 0.26 },
    { name: 'DM', role: 'midfielder', depth: 0.32, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.58, side: -0.26 },
    { name: 'LM', role: 'winger', depth: 0.62, side: 0.78 },
    { name: 'ST', role: 'striker', depth: 1, side: 0 },
    { name: 'RM', role: 'winger', depth: 0.62, side: -0.78 },
  ],
  // A midfield diamond: narrow, with the width coming from the full-backs.
  '41212': [
    { name: 'LB', role: 'fullBack', depth: 0.08, side: 0.78 },
    { name: 'CB', role: 'centreBack', depth: 0, side: 0.26 },
    { name: 'CB', role: 'centreBack', depth: 0, side: -0.26 },
    { name: 'RB', role: 'fullBack', depth: 0.08, side: -0.78 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: 0.42 },
    { name: 'DM', role: 'midfielder', depth: 0.36, side: 0 },
    { name: 'CM', role: 'midfielder', depth: 0.5, side: -0.42 },
    { name: 'AM', role: 'midfielder', depth: 0.72, side: 0 },
    { name: 'ST', role: 'striker', depth: 1, side: 0.22 },
    { name: 'ST', role: 'striker', depth: 1, side: -0.22 },
  ],
} satisfies Record<string, Slot[]>;
