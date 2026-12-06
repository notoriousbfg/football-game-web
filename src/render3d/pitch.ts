import {
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { HALF_LENGTH, HALF_WIDTH, PITCH } from '../config';

/**
 * The grass.
 *
 * The whole pitch is one flat rectangle with one big picture on it. The
 * picture is painted once, when the match loads: mown stripes, a little
 * speckle so it isn't a flat colour, worn patches in the goal mouths, and
 * the white lines. Painting the lines into the grass (rather than laying
 * them on top as separate shapes) means they can never flicker or float.
 */

/** How detailed the picture is. More is sharper up close but takes more memory. */
const PIXELS_PER_METRE = 28;
/** Width of each mown stripe and of the white lines, in metres. */
const STRIPE = 5.5;
const LINE = 0.12;

const GRASS = {
  light: '#3f8f3a',
  dark: '#357f33',
  /** Faint bands across the stripes: the mower's second pass. */
  crossBand: 'rgba(10, 40, 12, 0.07)',
  worn: 'rgba(120, 105, 60, 0.22)',
  line: 'rgba(240, 244, 236, 0.93)',
  /** What lies outside the advertising boards. */
  apron: '#3d4248',
  outside: '#15181d',
} as const;

/** Grass reaches this far past the lines: out to the advertising boards. */
export const EDGE_X = HALF_LENGTH + PITCH.runoff;
export const EDGE_Y = HALF_WIDTH + PITCH.runoff;

export function createPitch(sharpness: number): Group {
  const group = new Group();

  const texture = new CanvasTexture(paintGrass());
  texture.colorSpace = SRGBColorSpace;
  // Keeps the far side of the pitch sharp when seen at a shallow angle.
  texture.anisotropy = sharpness;

  const grass = new Mesh(
    new PlaneGeometry(EDGE_X * 2, EDGE_Y * 2),
    new MeshStandardMaterial({ map: texture, roughness: 0.92, metalness: 0 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  group.add(grass);

  // The concrete the stands are built on, and the dark ground beyond.
  group.add(flatGround(EDGE_X * 2 + 60, EDGE_Y * 2 + 60, GRASS.apron, -0.02));
  group.add(flatGround(1600, 1600, GRASS.outside, -0.05));
  return group;
}

function flatGround(length: number, width: number, colour: string, height: number): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(length, width),
    new MeshStandardMaterial({ color: colour, roughness: 1 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  mesh.receiveShadow = true;
  return mesh;
}

function paintGrass(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(EDGE_X * 2 * PIXELS_PER_METRE);
  canvas.height = Math.round(EDGE_Y * 2 * PIXELS_PER_METRE);
  const ctx = canvas.getContext('2d')!;

  // From here on, draw in metres with the centre spot at 0, 0 and the far touchline at the top.
  ctx.scale(PIXELS_PER_METRE, PIXELS_PER_METRE);
  ctx.translate(EDGE_X, EDGE_Y);
  ctx.scale(1, -1);

  // Stripes, counted outwards from the halfway line so both halves match.
  const stripes = Math.ceil(EDGE_X / STRIPE);
  for (let i = -stripes; i < stripes; i++) {
    ctx.fillStyle = Math.abs(i) % 2 === (i < 0 ? 1 : 0) ? GRASS.light : GRASS.dark;
    ctx.fillRect(i * STRIPE, -EDGE_Y, STRIPE + 0.05, EDGE_Y * 2);
  }
  ctx.fillStyle = GRASS.crossBand;
  for (let y = -EDGE_Y; y < EDGE_Y; y += STRIPE * 2) ctx.fillRect(-EDGE_X, y, EDGE_X * 2, STRIPE);

  // Worn grass where the keepers stand.
  for (const end of [-1, 1]) {
    const worn = ctx.createRadialGradient(end * (HALF_LENGTH - 2), 0, 0.5, end * (HALF_LENGTH - 2), 0, 7);
    worn.addColorStop(0, GRASS.worn);
    worn.addColorStop(1, 'rgba(120, 105, 60, 0)');
    ctx.fillStyle = worn;
    ctx.fillRect(end * HALF_LENGTH - 9, -9, 18, 18);
  }

  speckle(ctx);
  drawLines(ctx);
  return canvas;
}

/** Makes every pixel a touch lighter or darker at random, so the grass has some grain. */
function speckle(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const change = 0.93 + Math.random() * 0.14;
    pixels[i] *= change;
    pixels[i + 1] *= change;
    pixels[i + 2] *= change;
  }
  ctx.putImageData(image, 0, 0);
}

function drawLines(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = GRASS.line;
  ctx.fillStyle = GRASS.line;
  ctx.lineWidth = LINE;

  ctx.strokeRect(-HALF_LENGTH, -HALF_WIDTH, PITCH.length, PITCH.width);
  line(ctx, 0, -HALF_WIDTH, 0, HALF_WIDTH);
  circle(ctx, 0, 0, PITCH.centreCircleRadius, 0, Math.PI * 2);
  spot(ctx, 0, 0);

  for (const end of [-1, 1]) {
    const goalLine = end * HALF_LENGTH;
    // The boxes are drawn from the goal line back towards the middle.
    box(ctx, goalLine, -end * PITCH.penaltyAreaDepth, PITCH.penaltyAreaWidth);
    box(ctx, goalLine, -end * PITCH.goalAreaDepth, PITCH.goalAreaWidth);

    const spotX = goalLine - end * PITCH.penaltySpotDistance;
    spot(ctx, spotX, 0);
    // The "D": the part of a circle round the penalty spot that is outside the box.
    const reach = Math.acos((PITCH.penaltyAreaDepth - PITCH.penaltySpotDistance) / PITCH.centreCircleRadius);
    const facing = end === 1 ? Math.PI : 0;
    circle(ctx, spotX, 0, PITCH.centreCircleRadius, facing - reach, facing + reach);

    // Corner arcs.
    for (const side of [-1, 1]) {
      const from = Math.atan2(-side, 0);
      const to = Math.atan2(0, -end);
      // Always the short way round, inside the pitch.
      const anticlockwise = end * side > 0;
      ctx.beginPath();
      ctx.arc(goalLine, side * HALF_WIDTH, PITCH.cornerArcRadius, from, to, anticlockwise);
      ctx.stroke();
    }
  }
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, from: number, to: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, from, to);
  ctx.stroke();
}

function spot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.arc(x, y, LINE * 1.3, 0, Math.PI * 2);
  ctx.fill();
}

/** A box on the goal line, `depth` metres into the pitch (negative for the right-hand end) and `width` across. */
function box(ctx: CanvasRenderingContext2D, goalLine: number, depth: number, width: number): void {
  ctx.strokeRect(Math.min(goalLine, goalLine + depth), -width / 2, Math.abs(depth), width);
}
