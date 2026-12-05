import { HALF_LENGTH, HALF_WIDTH, PITCH } from '../config';
import { seededRandom } from '../core/math';
import type { Camera } from './camera';
import type { Crowd, Projector } from './crowd';
import { createMarkings } from './markings';
import { BOARDS, COLOURS } from './palette';
import { createCanvas, plotLine, type Context } from './pixels';
import { STANDS, TREE_LINE, type Panel, type Point3 } from './stands';

/**
 * Everything that never moves: grass, markings, boards and stands (whose
 * shapes are in stands.ts).
 *
 * With a perspective camera the pitch changes shape on screen as the camera
 * slides, so it is redrawn every frame. That is cheap because it is only a
 * few dozen flat shapes and lines. The detailed parts (the crowd and the
 * board lettering) are painted once here and reused.
 */

export const SURROUND = {
  trackWidth: 3,
  boardHeight: 1,
  boardLength: 10,
  stripes: 20,
  bands: 12,
  lineThickness: 3,
} as const;

/** Outer edges of the grass, where the boards stand. */
const EDGE_X = HALF_LENGTH + PITCH.runoff;
const EDGE_Y = HALF_WIDTH + PITCH.runoff;

export class Stadium {
  private readonly markings = createMarkings();
  private readonly boards = paintBoardStrip();
  private readonly treeTile = paintTreeTile();
  private trees: CanvasPattern | null = null;
  /** The two alternating mown stripes, each a dithered blend of two greens. */
  private readonly stripeTiles = [
    paintGrassTile(COLOURS.grassLight, COLOURS.grassMid),
    paintGrassTile(COLOURS.grassMid, COLOURS.grassDark),
  ];
  private stripes: CanvasPattern[] | null = null;
  private readonly textureShift = new DOMMatrix();

  /** Where a point in the world is on this camera's screen, for the crowd. */
  private camera: Camera | null = null;
  private readonly project: Projector = ([x, y, z], out) => {
    out.x = this.camera!.screenX(x, y, z);
    out.y = this.camera!.screenY(x, y, z);
    return true;
  };

  constructor(private readonly crowd: Crowd) {}

  draw(ctx: Context, camera: Camera): void {
    this.camera = camera;
    this.drawStands(ctx, camera);
    this.drawGrass(ctx, camera);
    this.drawMarkings(ctx, camera);
    this.drawBoards(ctx, camera);
  }

  /** The trees, then the three stands this camera can see: the far one and the two ends. */
  private drawStands(ctx: Context, camera: Camera): void {
    this.trees ??= ctx.createPattern(this.treeTile, 'repeat')!;
    // Slide the texture with the camera so it stays attached to the trees.
    this.textureShift.e = Math.round(camera.screenX(0, EDGE_Y));
    this.textureShift.f = Math.round(camera.screenY(0, EDGE_Y));
    this.trees.setTransform(this.textureShift);

    ctx.fillStyle = COLOURS.outside;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (const panel of TREE_LINE) fillShape(ctx, camera, panel.corners, this.trees);
    for (const stand of STANDS) {
      // The camera looks out from where the near stand would be.
      if (stand.side === 'near') continue;
      for (const panel of stand.panels) {
        fillShape(ctx, camera, panel.corners, this.paintFor(panel));
        if (panel.surface === 'seats') this.crowd.draw(ctx, stand, this.project);
      }
    }
  }

  private paintFor(panel: Panel): string | CanvasPattern {
    switch (panel.surface) {
      case 'seats':
        return COLOURS.stand;
      case 'trees':
        return this.trees!;
      case 'roof':
        return COLOURS.roofTop;
      case 'fascia':
        return COLOURS.roofFascia;
      case 'wall':
        return COLOURS.standWall;
    }
  }

  private drawGrass(ctx: Context, camera: Camera): void {
    // A strip of track along the near side, in front of the camera.
    fillGround(ctx, camera, -EDGE_X, -EDGE_Y - SURROUND.trackWidth, EDGE_X, -EDGE_Y, COLOURS.track);

    // The dither is fixed to the screen, like a fine mesh over the picture.
    this.stripes ??= this.stripeTiles.map((tile) => ctx.createPattern(tile, 'repeat')!);

    const stripeWidth = (EDGE_X * 2) / SURROUND.stripes;
    for (let i = 0; i < SURROUND.stripes; i++) {
      const x = -EDGE_X + i * stripeWidth;
      fillGround(ctx, camera, x, -EDGE_Y, x + stripeWidth, EDGE_Y, this.stripes[i % 2]);
    }

    const bandWidth = (EDGE_Y * 2) / SURROUND.bands;
    for (let i = 0; i < SURROUND.bands; i += 2) {
      const y = -EDGE_Y + i * bandWidth;
      fillGround(ctx, camera, -EDGE_X, y, EDGE_X, y + bandWidth, COLOURS.grassBand);
    }
  }

  private drawMarkings(ctx: Context, camera: Camera): void {
    const { width, height } = ctx.canvas;
    ctx.fillStyle = COLOURS.line;

    for (const [x0, y0, x1, y1] of this.markings) {
      const fromX = camera.screenX(x0, y0);
      const fromY = camera.screenY(x0, y0);
      const toX = camera.screenX(x1, y1);
      const toY = camera.screenY(x1, y1);

      // Skip lines that are entirely off one side of the screen.
      if (Math.max(fromX, toX) < 0 || Math.min(fromX, toX) > width) continue;
      if (Math.max(fromY, toY) < 0 || Math.min(fromY, toY) > height) continue;

      plotLine(ctx, fromX, fromY, toX, toY, SURROUND.lineThickness);
    }
  }

  private drawBoards(ctx: Context, camera: Camera): void {
    const height = SURROUND.boardHeight;

    // The far boards face the camera squarely, so the pre-painted strip just needs resizing.
    const left = Math.round(camera.screenX(-EDGE_X, EDGE_Y));
    const right = Math.round(camera.screenX(EDGE_X, EDGE_Y));
    const top = Math.round(camera.screenY(0, EDGE_Y, height));
    const bottom = Math.round(camera.screenY(0, EDGE_Y, 0));
    ctx.drawImage(this.boards, left, top, right - left, bottom - top);

    // The boards behind each goal are seen almost edge-on.
    for (const x of [-EDGE_X, EDGE_X]) {
      const board: Point3[] = [
        [x, -EDGE_Y, 0],
        [x, EDGE_Y, 0],
        [x, EDGE_Y, height],
        [x, -EDGE_Y, height],
      ];
      fillShape(ctx, camera, board, COLOURS.endBoard);
    }
  }
}

function fillShape(
  ctx: Context,
  camera: Camera,
  points: readonly Point3[],
  fill: string | CanvasPattern,
): void {
  ctx.beginPath();
  for (const [x, y, z] of points) ctx.lineTo(camera.screenX(x, y, z), camera.screenY(x, y, z));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Fills a rectangle lying flat on the ground. */
function fillGround(
  ctx: Context,
  camera: Camera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fill: string | CanvasPattern,
): void {
  ctx.beginPath();
  ctx.moveTo(camera.screenX(x0, y0), camera.screenY(x0, y0));
  ctx.lineTo(camera.screenX(x1, y0), camera.screenY(x1, y0));
  ctx.lineTo(camera.screenX(x1, y1), camera.screenY(x1, y1));
  ctx.lineTo(camera.screenX(x0, y1), camera.screenY(x0, y1));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A small tile of one green flecked with another, for dithered grass. */
export function paintGrassTile(base: string, fleck: string): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(4, 4);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 4, 4);
  ctx.fillStyle = fleck;
  for (const [x, y] of [[0, 0], [2, 1], [1, 2], [3, 3], [2, 3], [0, 2]]) ctx.fillRect(x, y, 1, 1);
  return canvas;
}

/** One long image of all the far-side boards, end to end. */
function paintBoardStrip(): HTMLCanvasElement {
  const pixelsPerMetre = 24;
  const count = Math.round((EDGE_X * 2) / SURROUND.boardLength);
  const boardWidth = Math.round(((EDGE_X * 2) / count) * pixelsPerMetre);
  const height = SURROUND.boardHeight * pixelsPerMetre;
  const [canvas, ctx] = createCanvas(boardWidth * count, height);

  ctx.font = `bold ${height - 7}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Shuffle (Fisher-Yates) so each match shows a different run of boards.
  const order = [...BOARDS];
  for (let i = order.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [order[i], order[swap]] = [order[swap], order[i]];
  }

  for (let i = 0; i < count; i++) {
    const board = order[i % order.length];
    ctx.fillStyle = board.colour;
    ctx.fillRect(i * boardWidth, 0, boardWidth, height);
    ctx.fillStyle = 'textColour' in board ? board.textColour : COLOURS.boardText;
    ctx.fillText(board.text, (i + 0.5) * boardWidth, height / 2 + 1);
  }

  ctx.fillStyle = COLOURS.boardLip;
  ctx.fillRect(0, 0, canvas.width, 1);
  return canvas;
}

/** A small repeating tile of leaves, for the trees beyond the ground. */
export function paintTreeTile(): HTMLCanvasElement {
  const size = 32;
  const [canvas, ctx] = createCanvas(size, size);
  const random = seededRandom(1910);

  ctx.fillStyle = COLOURS.trees;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = COLOURS.treesLight;
  for (let i = 0; i < 70; i++) ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 2, 1);
  return canvas;
}
