import { HALF_LENGTH, HALF_WIDTH, PITCH, REPLAY, VIEW } from '../config';
import { jumpLiftOf } from '../sim/player';
import { showTurnOf } from '../sim/skill';
import type { Player, World } from '../sim/types';
import type { Crowd, Projector } from './crowd';
import { createMarkings } from './markings';
import { BOARDS, COLOURS } from './palette';
import type { Context } from './pixels';
import { between, ShotCamera, type OnScreen, type Point3 } from './shotCamera';
import { STANDS, TREE_LINE, type Panel } from './stands';
import type { NetRipple } from './netRipple';
import { PLAYER_SPRITE, type Sprite } from './sprites';
import { paintGrassTile, paintTreeTile, SURROUND } from './stadium';

/**
 * The goal replay's picture: the same world, seen from behind the shot (or
 * from one side of it, when players would be in the way of the ball).
 *
 * The match view can get away with flat tricks because its camera never
 * turns. This one can face any way, so everything here is described as
 * points in the world and put through the ShotCamera: the grass and stands
 * as flat shapes, the lines and goal frame as strokes, and the players and
 * ball as the usual sprites, scaled by how far away they are.
 */

/** Outer edges of the grass, where the boards stand. */
const EDGE_X = HALF_LENGTH + PITCH.runoff;
const EDGE_Y = HALF_WIDTH + PITCH.runoff;

const POST = PITCH.goalWidth / 2;
const BAR = PITCH.goalHeight;
/** The net slopes down to this height at the back, and its strands are this far apart. */
const NET_BACK_HEIGHT = BAR * 0.5;
const NET_SPACING = 0.45;
/** Thickness of the pitch lines and of the goal frame, in metres. */
const LINE_WIDTH = 0.14;
const FRAME_WIDTH = 0.13;
/** Half the width of the shadow under a player and under the ball, in metres. */
const PLAYER_SHADOW = 0.6;
const BALL_SHADOW = 0.16;
/**
 * Players are painted small for the match view, where it helps the pitch
 * feel big: about a metre tall beside a 2.44 metre goal. Seen from behind
 * the shot that looks wrong, so here they are drawn this much larger, which
 * makes them life-size against the goal.
 */
const PLAYER_SIZE = 1.7;
/** Lettering on the boards: its height as a share of the board's, and the size it is written at before scaling. */
const BOARD_TEXT = { height: 0.55, fontSize: 40 } as const;
/** Thickness of the ball's trail, in metres. */
const TRAIL_WIDTH = 0.1;

/** Something upright, drawn in order of distance so that nearer things overlap further ones. */
interface Upright {
  depth: number;
  draw(): void;
}

export class ShotView {
  private readonly camera = new ShotCamera();
  private readonly markings = createMarkings();
  private readonly grassTiles = [
    paintGrassTile(COLOURS.grassLight, COLOURS.grassMid),
    paintGrassTile(COLOURS.grassMid, COLOURS.grassDark),
  ];
  private readonly treeTile = paintTreeTile();
  private trees: CanvasPattern | null = null;
  private grass: CanvasPattern[] | null = null;
  private readonly uprights: Upright[] = [];
  /** Reused for every point looked up, so drawing a frame creates nothing new. */
  private readonly spot: OnScreen = { x: 0, y: 0, pixelsPerMetre: 0 };
  /** Which goal's net is being drawn: +1 or -1. */
  private netEnd = 0;
  /** Where the ball has just been, oldest first, and how far into the replay each was noted. */
  private readonly trail: { at: Point3; time: number }[] = [];

  /** Where a point in the world is on this camera's screen, for the crowd. */
  private readonly project: Projector = ([x, y, z], out) => {
    if (!this.camera.project(x, y, z, this.spot)) return false;
    out.x = this.spot.x;
    out.y = this.spot.y;
    return true;
  };

  constructor(
    private readonly ctx: Context,
    private readonly ballSprite: Sprite,
    /** Bends the netting when the ball has just hit it. */
    private readonly netRipple: NetRipple,
    /** The seats and supporters. */
    private readonly crowd: Crowd,
    /** The picture of a player, given how far they face away from the camera and to the right of the picture. */
    private readonly spriteOf: (player: Player, away: number, right: number) => Sprite,
  ) {}

  setViewport(width: number, height: number): void {
    this.camera.setViewport(width, height);
  }

  draw(world: World): void {
    const { ctx, camera } = this;
    const { goalX } = world.recorder;
    const end = Math.sign(goalX);
    camera.follow(world.recorder, world.ball.pos.x, world.ball.pos.y);

    ctx.fillStyle = COLOURS.backdrop;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.drawStands();
    this.drawGrass();
    this.drawMarkings();
    this.drawBoards(end);

    // Shadows lie on the grass, under everything upright.
    ctx.fillStyle = COLOURS.shotShadow;
    for (const player of world.players) this.drawShadow(player.pos.x, player.pos.y, PLAYER_SHADOW);
    this.drawShadow(world.ball.pos.x, world.ball.pos.y, BALL_SHADOW);

    // Then everything upright, furthest first. The goal goes in as two
    // pieces, so that a ball in the net is behind the posts but in front of
    // the netting at the back.
    const { uprights } = this;
    uprights.length = 0;
    for (const player of world.players) {
      uprights.push({ depth: camera.depthOf(player.pos.x, player.pos.y), draw: () => this.drawPlayer(player) });
    }
    const { pos } = world.ball;
    this.followBall(world);
    uprights.push({ depth: camera.depthOf(pos.x, pos.y, pos.z), draw: () => this.drawBall(world) });
    uprights.push({ depth: camera.depthOf(goalX + end * PITCH.goalDepth, 0), draw: () => this.drawNet(goalX, end) });
    uprights.push({ depth: camera.depthOf(goalX, 0), draw: () => this.drawGoalFrame(goalX) });

    uprights.sort((a, b) => b.depth - a.depth);
    for (const upright of uprights) upright.draw();
  }

  /** The ground outside the pitch, the trees, and the four stands, furthest first (see stands.ts). */
  private drawStands(): void {
    const { ctx, camera } = this;
    this.trees ??= ctx.createPattern(this.treeTile, 'repeat')!;

    const far = 200;
    this.fill([[-far, -far, 0], [far, -far, 0], [far, far, 0], [-far, far, 0]], COLOURS.outside);
    for (const panel of TREE_LINE) this.fill(panel.corners, this.trees);

    const stands = [...STANDS].sort((a, b) => camera.depthOf(...b.centre) - camera.depthOf(...a.centre));
    for (const stand of stands) {
      for (const panel of stand.panels) {
        this.fill(panel.corners, this.paintFor(panel));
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
        // This camera is down on the pitch, looking up at the roofs.
        return COLOURS.roofUnderside;
      case 'fascia':
        return COLOURS.roofFascia;
      case 'wall':
        return COLOURS.standWall;
    }
  }

  /** The mown stripes across the pitch, as in the match view. */
  private drawGrass(): void {
    this.grass ??= this.grassTiles.map((tile) => this.ctx.createPattern(tile, 'repeat')!);
    const stripeWidth = (EDGE_X * 2) / SURROUND.stripes;
    for (let i = 0; i < SURROUND.stripes; i++) {
      const x = -EDGE_X + i * stripeWidth;
      this.fill(
        [
          [x, -EDGE_Y, 0],
          [x + stripeWidth, -EDGE_Y, 0],
          [x + stripeWidth, EDGE_Y, 0],
          [x, EDGE_Y, 0],
        ],
        this.grass[i % 2],
      );
    }
  }

  private drawMarkings(): void {
    for (const [x0, y0, x1, y1] of this.markings) {
      this.stroke([x0, y0, 0], [x1, y1, 0], COLOURS.line, LINE_WIDTH);
    }
  }

  /** The advertising boards: lettered behind the goal being attacked, plain colours down the sides. */
  private drawBoards(end: number): void {
    const top = SURROUND.boardHeight;
    const length = SURROUND.boardLength;

    const count = Math.ceil((EDGE_Y * 2) / length);
    for (let i = 0; i < count; i++) {
      const board = BOARDS[i % BOARDS.length];
      const y0 = -EDGE_Y + i * length;
      const y1 = Math.min(EDGE_Y, y0 + length);
      const x = end * EDGE_X;
      this.fill([[x, y0, 0], [x, y1, 0], [x, y1, top], [x, y0, top]], board.colour);

      this.drawBoardText(board, x, (y0 + y1) / 2, end);
    }

    const sideCount = Math.ceil((EDGE_X * 2) / length);
    for (const side of [-1, 1]) {
      for (let i = 0; i < sideCount; i++) {
        const x0 = -EDGE_X + i * length;
        const x1 = Math.min(EDGE_X, x0 + length);
        const y = side * EDGE_Y;
        this.fill([[x0, y, 0], [x1, y, 0], [x1, y, top], [x0, y, top]], BOARDS[(i + 3) % BOARDS.length].colour);
      }
    }
  }

  /**
   * The lettering on a board behind the goal, centred on the board at `x, y`.
   * The camera rarely faces a board squarely, so the text is slanted and
   * squeezed to lie flat on it: the canvas is given the board's own two
   * directions on screen (along it, and up it) to write in.
   */
  private drawBoardText(board: (typeof BOARDS)[number], x: number, y: number, end: number): void {
    const { ctx, camera, spot } = this;
    const middle = SURROUND.boardHeight / 2;
    if (!camera.project(x, y, middle, spot)) return;
    const centreX = spot.x;
    const centreY = spot.y;
    // Too small on screen to read.
    if (spot.pixelsPerMetre * SURROUND.boardHeight * BOARD_TEXT.height < 6) return;

    // A metre along the board (the way the text reads, seen from the pitch) and a metre up it.
    if (!camera.project(x, y - end, middle, spot)) return;
    const alongX = spot.x - centreX;
    const alongY = spot.y - centreY;
    if (!camera.project(x, y, middle + 1, spot)) return;
    const upX = spot.x - centreX;
    const upY = spot.y - centreY;

    // Written at a fixed size and scaled, so small text keeps its shape.
    const scale = (SURROUND.boardHeight * BOARD_TEXT.height) / BOARD_TEXT.fontSize;
    ctx.save();
    ctx.transform(alongX * scale, alongY * scale, -upX * scale, -upY * scale, centreX, centreY);
    ctx.font = `bold ${BOARD_TEXT.fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'textColour' in board ? board.textColour : COLOURS.boardText;
    ctx.fillText(board.text, 0, 0);
    ctx.restore();
  }

  /** A soft dark oval on the grass, flatter the lower the camera's angle on it. */
  private drawShadow(x: number, y: number, halfWidth: number): void {
    const { ctx, camera, spot } = this;
    if (!camera.project(x, y, 0, spot)) return;
    const radius = halfWidth * spot.pixelsPerMetre;
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y, radius, radius * camera.slantAt(x, y), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPlayer(player: Player): void {
    const { camera } = this;
    const view = camera.viewOf(player.facing + showTurnOf(player));
    const sprite = this.spriteOf(player, view.away, view.right);
    const lift = jumpLiftOf(player);
    this.drawSprite(sprite, player.pos.x, player.pos.y, lift, PLAYER_SPRITE.anchorX, PLAYER_SPRITE.anchorY, PLAYER_SIZE);
  }

  /** Notes where the ball is, and forgets where it was more than REPLAY.trailTime ago. */
  private followBall(world: World): void {
    const { trail } = this;
    const { pos } = world.ball;
    const time = world.recorder.shownFor;
    // The clock going backwards means a new replay has started.
    if (trail.length > 0 && time < trail[trail.length - 1].time) trail.length = 0;
    // Nothing new to note while the game is paused.
    if (trail.length > 0 && time === trail[trail.length - 1].time) return;

    trail.push({ at: [pos.x, pos.y, pos.z], time });
    while (trail[0].time < time - REPLAY.trailTime / REPLAY.speed) trail.shift();
  }

  private drawBall(world: World): void {
    const { ctx, trail } = this;
    // The trail first: one line through everywhere the ball has just been.
    ctx.beginPath();
    let pixelsPerMetre = 0;
    for (let i = 1; i < trail.length; i++) {
      pixelsPerMetre = this.camera.traceLine(ctx, trail[i - 1].at, trail[i].at) || pixelsPerMetre;
    }
    ctx.strokeStyle = COLOURS.shotTrail;
    ctx.lineWidth = Math.max(1, TRAIL_WIDTH * pixelsPerMetre);
    ctx.stroke();

    const { pos } = world.ball;
    const sprite = this.ballSprite;
    this.drawSprite(sprite, pos.x, pos.y, pos.z, sprite.width / 2, sprite.height - 1);
  }

  /**
   * Draws a sprite standing at a point, sized for its distance. Sprites are
   * painted at VIEW.pixelsPerMetre, so that is what "life size" means.
   */
  private drawSprite(
    sprite: Sprite,
    x: number,
    y: number,
    z: number,
    anchorX: number,
    anchorY: number,
    size = 1,
  ): void {
    const { spot } = this;
    if (!this.camera.project(x, y, z, spot)) return;
    const scale = (spot.pixelsPerMetre / VIEW.pixelsPerMetre) * size;
    this.ctx.drawImage(
      sprite,
      Math.round(spot.x - anchorX * scale),
      Math.round(spot.y - anchorY * scale),
      Math.round(sprite.width * scale),
      Math.round(sprite.height * scale),
    );
  }

  /** The netting: the two sides, the roof and the back, with the frame that holds the back up. */
  private drawNet(goalX: number, end: number): void {
    this.netEnd = end;
    const backX = goalX + end * PITCH.goalDepth;
    for (const side of [-1, 1]) {
      const foot: Point3 = [goalX, side * POST, 0];
      const top: Point3 = [goalX, side * POST, BAR];
      const backTop: Point3 = [backX, side * POST, NET_BACK_HEIGHT];
      const backFoot: Point3 = [backX, side * POST, 0];
      this.netPanel(foot, top, backTop, backFoot);
      this.stroke(top, backTop, COLOURS.goalFrameShade, FRAME_WIDTH * 0.6);
      this.stroke(backTop, backFoot, COLOURS.goalFrameShade, FRAME_WIDTH * 0.6);
    }
    const left: Point3 = [backX, -POST, NET_BACK_HEIGHT];
    const right: Point3 = [backX, POST, NET_BACK_HEIGHT];
    this.netPanel([backX, -POST, 0], left, right, [backX, POST, 0]);
    this.netPanel([goalX, -POST, BAR], left, right, [goalX, POST, BAR]);
    this.stroke(left, right, COLOURS.goalFrameShade, FRAME_WIDTH * 0.6);
  }

  /** The two posts and the crossbar. */
  private drawGoalFrame(goalX: number): void {
    this.stroke([goalX, -POST, 0], [goalX, -POST, BAR], COLOURS.goalFrame, FRAME_WIDTH);
    this.stroke([goalX, POST, 0], [goalX, POST, BAR], COLOURS.goalFrame, FRAME_WIDTH);
    this.stroke([goalX, -POST, BAR], [goalX, POST, BAR], COLOURS.goalFrame, FRAME_WIDTH);
  }

  /** A four-cornered panel of netting: a faint fill plus a mesh of strands both ways. */
  private netPanel(a: Point3, b: Point3, c: Point3, d: Point3): void {
    const { ctx } = this;
    this.fill([a, b, c, d], COLOURS.netFill);

    ctx.beginPath();
    this.strands(a, b, d, c);
    this.strands(a, d, b, c);
    ctx.strokeStyle = COLOURS.net;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** Adds evenly spaced lines running from the edge from0-from1 across to the edge to0-to1. */
  private strands(from0: Point3, from1: Point3, to0: Point3, to1: Point3): void {
    const length = Math.hypot(from1[0] - from0[0], from1[1] - from0[1], from1[2] - from0[2]);
    const count = Math.max(1, Math.round(length / NET_SPACING));
    for (let i = 0; i <= count; i++) {
      const points = this.netRipple.strandPoints(this.netEnd, between(from0, from1, i / count), between(to0, to1, i / count));
      for (let piece = 1; piece < points.length; piece++) this.camera.traceLine(this.ctx, points[piece - 1], points[piece]);
    }
  }

  /** Fills a flat shape given by its corners in the world. */
  private fill(corners: readonly Point3[], style: string | CanvasPattern): void {
    if (!this.camera.tracePolygon(this.ctx, corners)) return;
    this.ctx.fillStyle = style;
    this.ctx.fill();
  }

  /** Draws a line between two points in the world, `width` metres thick. */
  private stroke(a: Point3, b: Point3, colour: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    const pixelsPerMetre = this.camera.traceLine(ctx, a, b);
    if (pixelsPerMetre === 0) return;
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(1, width * pixelsPerMetre);
    ctx.stroke();
  }
}
