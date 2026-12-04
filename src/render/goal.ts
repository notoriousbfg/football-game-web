import { HALF_LENGTH, PITCH } from '../config';
import type { Camera } from './camera';
import type { NetRipple } from './netRipple';
import { COLOURS } from './palette';
import { plotLine, type Context } from './pixels';

type Point3 = readonly [x: number, y: number, z: number];

/** How high the net is at the back, as a share of the crossbar height. */
const BACK_HEIGHT = 0.5;
const NET_SPACING = 0.45;
const POST = PITCH.goalWidth / 2;

/**
 * Each goal is drawn as two halves so that things inside it (the keeper,
 * the ball) can be drawn in between: the far half first, the near half last.
 */
export const GOAL_FAR_DEPTH = POST;
export const GOAL_NEAR_DEPTH = -POST;

/**
 * Draws half of one goal. `end` is +1 for the goal at the +x end of the
 * pitch, -1 for the other. `half` is 'far' or 'near' relative to the camera.
 * `ripple` bends the netting when the ball has just hit it.
 */
export function drawGoalHalf(
  ctx: Context,
  camera: Camera,
  end: 1 | -1,
  half: 'far' | 'near',
  ripple: NetRipple,
): void {
  const lineX = end * HALF_LENGTH;
  const backX = end * (HALF_LENGTH + PITCH.goalDepth);

  const centre = camera.screenX(lineX, 0);
  if (centre < -80 || centre > ctx.canvas.width + 80) return;

  const bar = PITCH.goalHeight;
  const backBar = bar * BACK_HEIGHT;
  const side = half === 'far' ? 1 : -1;
  const net: Net = { ripple, end };

  // The four corners of the side panel on this half's post.
  const foot: Point3 = [lineX, side * POST, 0];
  const top: Point3 = [lineX, side * POST, bar];
  const backTop: Point3 = [backX, side * POST, backBar];
  const backFoot: Point3 = [backX, side * POST, 0];

  if (half === 'far') {
    const nearTop: Point3 = [lineX, -POST, bar];
    const nearBackTop: Point3 = [backX, -POST, backBar];
    const nearBackFoot: Point3 = [backX, -POST, 0];

    netPanel(ctx, camera, net, foot, top, backTop, backFoot);
    netPanel(ctx, camera, net, nearBackFoot, nearBackTop, backTop, backFoot);
    netPanel(ctx, camera, net, nearTop, top, backTop, nearBackTop);
    bar3(ctx, camera, nearBackTop, backTop, COLOURS.goalFrameShade, 2);
    bar3(ctx, camera, top, backTop, COLOURS.goalFrameShade, 2);
    bar3(ctx, camera, backTop, backFoot, COLOURS.goalFrameShade, 2);
    bar3(ctx, camera, foot, top, COLOURS.goalFrame, 3);
    bar3(ctx, camera, nearTop, top, COLOURS.goalFrame, 3);
  } else {
    netPanel(ctx, camera, net, foot, top, backTop, backFoot);
    bar3(ctx, camera, top, backTop, COLOURS.goalFrameShade, 2);
    bar3(ctx, camera, backTop, backFoot, COLOURS.goalFrameShade, 2);
    bar3(ctx, camera, foot, top, COLOURS.goalFrame, 3);
  }
}

/** Which goal a piece of netting belongs to, and what is moving it. */
interface Net {
  ripple: NetRipple;
  end: number;
}

function between(a: Point3, b: Point3, t: number): Point3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function distance(a: Point3, b: Point3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

/** A four-cornered panel of netting: a faint fill plus a mesh of lines. */
function netPanel(ctx: Context, camera: Camera, net: Net, a: Point3, b: Point3, c: Point3, d: Point3): void {
  ctx.beginPath();
  for (const [x, y, z] of [a, b, c, d]) ctx.lineTo(camera.screenX(x, y, z), camera.screenY(x, y, z));
  ctx.closePath();
  ctx.fillStyle = COLOURS.netFill;
  ctx.fill();

  ctx.beginPath();
  strands(ctx, camera, net, a, b, d, c);
  strands(ctx, camera, net, a, d, b, c);
  ctx.strokeStyle = COLOURS.net;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Adds evenly spaced lines running from the edge from0-from1 across to the edge to0-to1. */
function strands(
  ctx: Context,
  camera: Camera,
  net: Net,
  from0: Point3,
  from1: Point3,
  to0: Point3,
  to1: Point3,
): void {
  const count = Math.max(1, Math.round(distance(from0, from1) / NET_SPACING));
  for (let i = 0; i <= count; i++) {
    const points = net.ripple.strandPoints(net.end, between(from0, from1, i / count), between(to0, to1, i / count));
    points.forEach(([x, y, z], index) => {
      if (index === 0) ctx.moveTo(camera.screenX(x, y, z), camera.screenY(x, y, z));
      else ctx.lineTo(camera.screenX(x, y, z), camera.screenY(x, y, z));
    });
  }
}

function bar3(ctx: Context, camera: Camera, a: Point3, b: Point3, colour: string, thickness: number): void {
  ctx.fillStyle = colour;
  plotLine(
    ctx,
    camera.screenX(a[0], a[1], a[2]),
    camera.screenY(a[0], a[1], a[2]),
    camera.screenX(b[0], b[1], b[2]),
    camera.screenY(b[0], b[1], b[2]),
    thickness,
  );
}
