import { seededRandom } from '../core/math';
import type { World } from '../sim/types';
import { COLOURS, SKIN_TONES, type Kit } from './palette';
import { createCanvas, type Context } from './pixels';
import { STANDS, type Point3, type Stand } from './stands';

/**
 * The seats and the supporters in them.
 *
 * Each stand's seating is painted once, flat, as a long picture: one row of
 * seats per strip, a supporter in most of them, stairways between the
 * blocks. Many of the supporters wear the home side's colours.
 *
 * They move by swapping pictures. Each stand is painted four times with the
 * same people in the same seats: sitting still, shifting about, arms up, and
 * arms up mid-jump. Normally each stretch of a row drifts between the
 * first two in its own time, so there is always a little movement somewhere.
 * When the home side scores, the home supporters are on their feet and
 * every stretch flicks between the last two.
 *
 * To draw it, the picture is cut into short pieces along each row, and
 * each piece is stretched onto the place its seats occupy on screen. The
 * pieces are short enough that the stretching looks like true perspective,
 * so one routine serves both the match camera and the replay camera: each
 * just says where a point in the world lands on its screen.
 */

/** Sizes of the seating, in metres, and of its picture, in pixels. */
const SEATING = {
  seatWidth: 0.5,
  rowDepth: 0.85,
  /** Each seat in the picture is this many pixels wide and tall. */
  seatPixels: 8,
  rowPixels: 12,
  /** A stairway after every this many seats. */
  blockOfSeats: 16,
  /** Share of seats with nobody in them, */
  empty: 0.12,
  /** share of supporters wearing the home shirt, */
  inHomeColours: 0.45,
  /** and share with their arms in the air. */
  armsUp: 0.08,
  /** Rows are drawn in pieces this many metres long. */
  pieceLength: 9,

  /** Share of supporters who shift in their seats now and then, and how often a piece of a row changes, per second. */
  fidgets: 0.3,
  fidgetRate: 1.3,
  /** When the home side scores: the share of the other supporters who join in, and jumps per second. */
  neutralsWhoCheer: 0.35,
  jumpRate: 3.5,
} as const;

/** The pictures of a stand: the same people, doing four different things. */
const MOODS = ['still', 'shifting', 'armsUp', 'jumping'] as const;
type Mood = (typeof MOODS)[number];

/** Tells the crowd where a point in the world is on screen. Returns false if it can't be seen. */
export type Projector = (point: Point3, out: { x: number; y: number }) => boolean;

interface Seating {
  /** One picture per mood, in the order of MOODS. */
  pictures: HTMLCanvasElement[];
  rows: number;
  seats: number;
}

export class Crowd {
  private readonly seating = new Map<Stand, Seating>();
  private readonly corner = { x: 0, y: 0 };

  /** Are the home supporters celebrating a goal right now? */
  private celebrating = false;
  private now = 0;

  constructor(homeKit: Kit) {
    STANDS.forEach((stand, index) => {
      // The same seed for every mood, so that the same people are in the same seats in each.
      const pictures = MOODS.map((mood) => paintSeating(stand, homeKit, mood, seededRandom(1899 + index)));
      const seats = Math.floor(stand.length / SEATING.seatWidth);
      this.seating.set(stand, { pictures, rows: rowsOf(stand), seats });
    });
  }

  /** Call once per frame, before drawing. */
  update(world: World): void {
    this.now = performance.now() / 1000;
    // After a goal the side that conceded kicks off, so this is a goal for the home side.
    const afterGoal = world.phase === 'goal' || world.phase === 'replay';
    this.celebrating = afterGoal && world.kickOffTeam === 'away';
  }

  /** Which picture a piece of a row shows right now. Each piece keeps its own time, so they don't all move at once. */
  private pictureFor(row: number, piece: number): number {
    const offset = row * 0.37 + piece * 0.61;
    if (this.celebrating) return 2 + (Math.floor(this.now * SEATING.jumpRate * 2 + offset * 5) % 2);
    return Math.floor(this.now * SEATING.fidgetRate + offset * 7) % 2;
  }

  /** Draws one stand's seats and supporters. */
  draw(ctx: Context, stand: Stand, project: Projector): void {
    const { pictures, rows, seats } = this.seating.get(stand)!;
    const { corner } = this;
    const pieces = Math.ceil(stand.length / SEATING.pieceLength);
    const { width, height } = ctx.canvas;

    for (let row = 0; row < rows; row++) {
      const front = row / rows;
      const back = (row + 1) / rows;
      // The picture's top strip is the back row.
      const sourceY = (rows - 1 - row) * SEATING.rowPixels;

      for (let piece = 0; piece < pieces; piece++) {
        const from = piece / pieces;
        const to = (piece + 1) / pieces;

        // Three corners of the piece on screen: front left, front right, back left.
        if (!project(stand.seatAt(from, front), corner)) continue;
        const frontLeftX = corner.x;
        const frontLeftY = corner.y;
        if (!project(stand.seatAt(to, front), corner)) continue;
        const frontRightX = corner.x;
        const frontRightY = corner.y;
        if (!project(stand.seatAt(from, back), corner)) continue;
        const backLeftX = corner.x;
        const backLeftY = corner.y;

        // Off the screen altogether.
        if (Math.max(frontLeftX, frontRightX, backLeftX) < 0 || Math.min(frontLeftX, frontRightX, backLeftX) > width) continue;
        if (Math.max(frontLeftY, frontRightY, backLeftY) < 0 || Math.min(frontLeftY, frontRightY, backLeftY) > height) continue;

        const sourceX = Math.floor(from * seats) * SEATING.seatPixels;
        const sourceWidth = Math.floor(to * seats) * SEATING.seatPixels - sourceX;
        if (sourceWidth <= 0) continue;

        // Stretch the piece so that its corners land on those three points.
        ctx.save();
        ctx.transform(
          (frontRightX - frontLeftX) / sourceWidth,
          (frontRightY - frontLeftY) / sourceWidth,
          (frontLeftX - backLeftX) / SEATING.rowPixels,
          (frontLeftY - backLeftY) / SEATING.rowPixels,
          backLeftX,
          backLeftY,
        );
        // A sliver wider and taller than its place, so no gaps show between pieces.
        ctx.drawImage(pictures[this.pictureFor(row, piece)], sourceX, sourceY, sourceWidth, SEATING.rowPixels, 0, 0, sourceWidth + 0.5, SEATING.rowPixels + 0.5);
        ctx.restore();
      }
    }
  }
}

function rowsOf(stand: Stand): number {
  return Math.round(stand.depth / SEATING.rowDepth);
}

/** Paints a stand's seating flat, in one mood: the back row along the top, the front row along the bottom. */
function paintSeating(stand: Stand, homeKit: Kit, mood: Mood, random: () => number): HTMLCanvasElement {
  const seats = Math.floor(stand.length / SEATING.seatWidth);
  const rows = rowsOf(stand);
  const { seatPixels, rowPixels } = SEATING;
  const [picture, ctx] = createCanvas(seats * seatPixels, rows * rowPixels);

  const skins = Object.values(SKIN_TONES);
  const homeColours = homeKit.stripes ? [homeKit.shirt, homeKit.shirt, homeKit.stripes] : [homeKit.shirt];
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
  const block = (x: number, y: number, width: number, height: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, width, height);
  };

  for (let row = 0; row < rows; row++) {
    const top = row * rowPixels;
    // The concrete step the row stands on, darker under the row behind.
    block(0, top, picture.width, rowPixels, COLOURS.terrace);
    block(0, top, picture.width, 2, COLOURS.terraceShade);

    for (let seat = 0; seat < seats; seat++) {
      const left = seat * seatPixels;

      // Everything about the person in this seat is decided here, the same
      // way whatever the mood, so that they are the same person in each picture.
      const empty = random() < SEATING.empty;
      const inHomeColours = random() < SEATING.inHomeColours;
      const shirt = inHomeColours ? pick(homeColours) : pick(COLOURS.crowd);
      const skin = pick(skins);
      const hair = pick(COLOURS.crowdHair);
      const alwaysArmsUp = random() < SEATING.armsUp;
      const fidgets = random() < SEATING.fidgets;
      const cheers = inHomeColours || random() < SEATING.neutralsWhoCheer;

      if (seat % SEATING.blockOfSeats === SEATING.blockOfSeats - 1) {
        // A stairway: two steps to each row.
        block(left, top, seatPixels, rowPixels, COLOURS.stairs);
        block(left, top + rowPixels / 2 - 1, seatPixels, 1, COLOURS.terraceShade);
        block(left, top + rowPixels - 1, seatPixels, 1, COLOURS.terraceShade);
        continue;
      }

      // The seat: a back, and the pad below it.
      block(left + 1, top + 4, 6, 5, COLOURS.seat);
      block(left + 1, top + 9, 6, 2, COLOURS.seatShade);
      if (empty) continue;

      // Someone in it: shoulders, head and hair, a pixel higher when shifting or jumping.
      const celebrating = cheers && (mood === 'armsUp' || mood === 'jumping');
      const raised = (mood === 'shifting' && fidgets) || (mood === 'jumping' && cheers);
      const y = top - (raised ? 1 : 0);
      block(left + 1, y + 5, 6, 5, shirt);
      block(left + 3, y + 2, 2, 3, skin);
      block(left + 3, y + 1, 2, 1, hair);
      if (alwaysArmsUp || celebrating) {
        block(left + 1, y + 2, 1, 3, skin);
        block(left + 6, y + 2, 1, 3, skin);
      }
    }
  }
  return picture;
}
