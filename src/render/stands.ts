import { HALF_LENGTH, HALF_WIDTH, PITCH } from '../config';

/**
 * The shape of the stadium, modelled on Dean Court in Bournemouth: four
 * separate single-tier stands, one along each side of the pitch, each under
 * its own flat cantilever roof, with the corners between them left open and
 * the trees of the park showing behind.
 *
 * This file only describes the shapes, as flat panels in the world (metres).
 * The match view (stadium.ts) and the replay view (shotView.ts) each put
 * them through their own camera and choose their own paints, so the two
 * pictures always show the same ground.
 */

export type Point3 = readonly [x: number, y: number, z: number];

/** What a panel is made of, which decides how each view paints it. */
export type Surface = 'seats' | 'wall' | 'roof' | 'fascia' | 'trees';

export interface Panel {
  surface: Surface;
  corners: readonly Point3[];
}

export interface Stand {
  /** Which side of the pitch it is on: 'near' is the side the match camera sits on. */
  side: 'far' | 'near' | 'left' | 'right';
  /** The middle of the stand on the ground, for sorting stands by distance. */
  centre: Point3;
  /** In the order to paint them. */
  panels: Panel[];
  /** The seating: how long it is and how far it goes back, in metres, */
  length: number;
  depth: number;
  /** and the point on it `along` from one end (0 to 1) and `back` from the front row (0 to 1). */
  seatAt(along: number, back: number): Point3;
}

/** Outer edges of the grass, where the advertising boards stand. */
const EDGE_X = HALF_LENGTH + PITCH.runoff;
const EDGE_Y = HALF_WIDTH + PITCH.runoff;

/** Sizes of a stand, in metres. */
interface StandSize {
  /** How far each end stops short of the corner of the pitch, leaving the corner open. */
  shortOfCorner: number;
  /** From the front row back to the back row, and the height of each. */
  depth: number;
  frontHeight: number;
  backHeight: number;
  /** The roof: how far back from the front row its front edge is, and how high. */
  roofSetBack: number;
  roofHeight: number;
  /** The white band along the roof's front edge. */
  fasciaHeight: number;
}

const SIDE_STAND: StandSize = {
  shortOfCorner: 3,
  depth: 14,
  frontHeight: 1,
  backHeight: 8,
  roofSetBack: 3,
  roofHeight: 11,
  fasciaHeight: 0.8,
};

/** The stands behind the goals are a little smaller, and the one at the right-hand end smaller still. */
const END_STAND: StandSize = { ...SIDE_STAND, depth: 12, backHeight: 7, roofHeight: 10 };
const SMALL_END_STAND: StandSize = { ...SIDE_STAND, depth: 10, backHeight: 6, roofHeight: 9 };

/** The line of trees beyond the stands: how far behind the boards, and how tall. */
const TREES = { distance: 30, height: 13 } as const;

/**
 * Builds one stand. It runs along the edge of the pitch from `from` to `to`
 * (points on the ground, x and y) and rises away from the pitch in the
 * direction `outX, outY`.
 */
function buildStand(
  side: Stand['side'],
  from: readonly [number, number],
  to: readonly [number, number],
  outX: number,
  outY: number,
  size: StandSize,
): Stand {
  /** A point `along` the stand (0 at one end, 1 at the other), `back` metres from the front row, `up` metres high. */
  const at = (along: number, back: number, up: number): Point3 => [
    from[0] + (to[0] - from[0]) * along + outX * back,
    from[1] + (to[1] - from[1]) * along + outY * back,
    up,
  ];
  const { depth, frontHeight, backHeight, roofSetBack, roofHeight, fasciaHeight } = size;

  /** The wall closing off one end of the stand, under the seats and up to the roof at the back. */
  const endWall = (along: number): Panel => ({
    surface: 'wall',
    corners: [at(along, 0, 0), at(along, 0, frontHeight), at(along, depth, backHeight), at(along, depth, 0)],
  });

  return {
    side,
    centre: at(0.5, depth / 2, 0),
    length: Math.hypot(to[0] - from[0], to[1] - from[1]),
    depth,
    seatAt: (along, back) => at(along, back * depth, frontHeight + back * (backHeight - frontHeight)),
    panels: [
      // The back wall, up to the roof.
      { surface: 'wall', corners: [at(0, depth, 0), at(1, depth, 0), at(1, depth, roofHeight), at(0, depth, roofHeight)] },
      endWall(0),
      endWall(1),
      // The bank of seats.
      {
        surface: 'seats',
        corners: [at(0, 0, frontHeight), at(1, 0, frontHeight), at(1, depth, backHeight), at(0, depth, backHeight)],
      },
      // The roof, reaching forward over the seats from the back wall, and the band along its front edge.
      {
        surface: 'roof',
        corners: [at(0, roofSetBack, roofHeight), at(1, roofSetBack, roofHeight), at(1, depth, roofHeight), at(0, depth, roofHeight)],
      },
      {
        surface: 'fascia',
        corners: [
          at(0, roofSetBack, roofHeight - fasciaHeight),
          at(1, roofSetBack, roofHeight - fasciaHeight),
          at(1, roofSetBack, roofHeight),
          at(0, roofSetBack, roofHeight),
        ],
      },
    ],
  };
}

function sideStand(side: 'far' | 'near', sign: number): Stand {
  const reach = EDGE_X - SIDE_STAND.shortOfCorner;
  return buildStand(side, [-reach, sign * EDGE_Y], [reach, sign * EDGE_Y], 0, sign, SIDE_STAND);
}

function endStand(side: 'left' | 'right', sign: number, size: StandSize): Stand {
  const reach = EDGE_Y - size.shortOfCorner;
  return buildStand(side, [sign * EDGE_X, -reach], [sign * EDGE_X, reach], sign, 0, size);
}

/** The four stands. */
export const STANDS: readonly Stand[] = [
  sideStand('far', 1),
  sideStand('near', -1),
  endStand('left', -1, END_STAND),
  endStand('right', 1, SMALL_END_STAND),
];

/** The trees, as four tall flat panels boxing the ground in. */
export const TREE_LINE: readonly Panel[] = (() => {
  const x = EDGE_X + TREES.distance;
  const y = EDGE_Y + TREES.distance;
  const corners: [number, number][] = [[-x, y], [x, y], [x, -y], [-x, -y]];
  return corners.map((corner, i): Panel => {
    const next = corners[(i + 1) % corners.length];
    return {
      surface: 'trees',
      corners: [[corner[0], corner[1], 0], [next[0], next[1], 0], [next[0], next[1], TREES.height], [corner[0], corner[1], TREES.height]],
    };
  });
})();
