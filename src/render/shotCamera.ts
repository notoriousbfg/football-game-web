import { REPLAY } from '../config';
import { clamp, lerp } from '../core/math';

/** A position in the world, in metres: along the pitch, across it, and up. */
export type Point3 = readonly [x: number, y: number, z: number];

/** Where something lands on the canvas, and how big a metre is there. */
export interface OnScreen {
  x: number;
  y: number;
  /** Canvas pixels per metre at that distance from the camera. */
  pixelsPerMetre: number;
}

/** Nothing closer to the camera than this is drawn, in metres. */
const NEAR = 0.6;

/**
 * The camera for the goal replay: a free camera that can stand anywhere and
 * look in any direction, unlike the match camera, which only slides.
 *
 * It works the way every 3D camera does. Each point is first described from
 * the camera's own point of view (how far to its right, how far up, how far
 * in front), and then things further in front are drawn nearer the middle of
 * the screen: divide by the distance.
 */
export class ShotCamera {
  /** Where the camera is. */
  private x = 0;
  private y = 0;
  private z = 0;
  /** The three directions of its point of view: forward, right and up. Each is one metre long. */
  private forward: Point3 = [1, 0, 0];
  private right: Point3 = [0, -1, 0];
  private up: Point3 = [0, 0, 1];

  private width = 0;
  private height = 0;
  /** The lens: canvas pixels per metre, multiplied by distance in front of the camera. */
  private lens = 1;

  setViewport(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.lens = width / 2 / Math.tan(REPLAY.fieldOfView / 2);
  }

  /**
   * Stands on the line from the middle of the goal out through the spot the
   * shot was struck from, and looks at the goal. It starts behind that spot
   * and then follows the ball in towards the goal, keeping its distance
   * behind it, until it is as close to the goal as it is allowed to go.
   */
  follow(shotX: number, shotY: number, goalX: number, ballX: number, ballY: number): void {
    // The direction from the goal out to the shot, along the ground.
    let outX = shotX - goalX;
    let outY = shotY;
    const shotFromGoal = Math.hypot(outX, outY);
    if (shotFromGoal < 1) {
      // Struck from on the goal line: just stand straight out from the goal.
      outX = -Math.sign(goalX);
      outY = 0;
    } else {
      outX /= shotFromGoal;
      outY /= shotFromGoal;
    }

    // How far out from the goal the ball is, measured along that line.
    const ballFromGoal = (ballX - goalX) * outX + ballY * outY;
    const furthest = shotFromGoal + REPLAY.cameraBehind;
    const nearest = Math.min(REPLAY.closestToGoal, furthest);
    const fromGoal = clamp(ballFromGoal + REPLAY.cameraBehind, nearest, furthest);

    // It comes down as it moves in.
    const closeness = furthest > nearest ? (furthest - fromGoal) / (furthest - nearest) : 1;
    this.x = goalX + outX * fromGoal;
    this.y = outY * fromGoal;
    this.z = lerp(REPLAY.cameraHeight, REPLAY.closeHeight, closeness);
    this.lookAt(goalX, 0, REPLAY.lookAtHeight);
  }

  private lookAt(x: number, y: number, z: number): void {
    const fx = x - this.x;
    const fy = y - this.y;
    const fz = z - this.z;
    const length = Math.hypot(fx, fy, fz);
    this.forward = [fx / length, fy / length, fz / length];

    // "Right" is level with the ground and square to forward; "up" is square to both.
    const [ax, ay, az] = this.forward;
    const flat = Math.hypot(ax, ay);
    this.right = [ay / flat, -ax / flat, 0];
    const [rx, ry] = this.right;
    this.up = [ry * az, -rx * az, rx * ay - ry * ax];
  }

  /** How far in front of the camera a point is, in metres. Negative means behind it. */
  depthOf(x: number, y: number, z = 0): number {
    return dot(this.forward, x - this.x, y - this.y, z - this.z);
  }

  /** How far the camera is above the ground, as a share of its distance to a point: flattens shadows. */
  slantAt(x: number, y: number): number {
    return this.z / Math.hypot(x - this.x, y - this.y, this.z);
  }

  /**
   * How a player facing this way on the pitch looks from here: how much of
   * their facing is away from the camera, and how much to the right of the
   * picture (each -1 to 1).
   */
  viewOf(facing: number): { away: number; right: number } {
    const x = Math.cos(facing);
    const y = Math.sin(facing);
    return { away: dot(this.forward, x, y, 0), right: dot(this.right, x, y, 0) };
  }

  /**
   * Works out where a point lands on the canvas, writing it into `out`.
   * Returns false, leaving `out` alone, if the point is behind the camera.
   */
  project(x: number, y: number, z: number, out: OnScreen): boolean {
    const depth = this.depthOf(x, y, z);
    if (depth < NEAR) return false;
    const [across, above] = this.inView(x, y, z);
    out.pixelsPerMetre = this.lens / depth;
    out.x = this.width / 2 + across * out.pixelsPerMetre;
    out.y = this.height / 2 - above * out.pixelsPerMetre;
    return true;
  }

  /**
   * Starts a canvas path round a flat shape with these corners. Any part of
   * the shape behind the camera is cut off first: without that, corners
   * behind the camera would be drawn in nonsense places. Returns false if
   * none of it is in front.
   */
  tracePolygon(ctx: CanvasRenderingContext2D, corners: readonly Point3[]): boolean {
    ctx.beginPath();
    let drawn = false;
    for (let i = 0; i < corners.length; i++) {
      const from = corners[i];
      const to = corners[(i + 1) % corners.length];
      const fromDepth = this.depthOf(...from);
      const toDepth = this.depthOf(...to);

      if (fromDepth >= NEAR) {
        this.lineTo(ctx, from);
        drawn = true;
      }
      // This edge passes the camera: add the point where it does.
      if (fromDepth >= NEAR !== toDepth >= NEAR) {
        this.lineTo(ctx, between(from, to, (NEAR - fromDepth) / (toDepth - fromDepth)));
        drawn = true;
      }
    }
    ctx.closePath();
    return drawn;
  }

  /**
   * Adds a straight line between two points to the current canvas path,
   * shortened if part of it is behind the camera. Returns the pixels per
   * metre half way along it (for choosing a thickness), or 0 if none of it
   * can be seen.
   */
  traceLine(ctx: CanvasRenderingContext2D, a: Point3, b: Point3): number {
    const aDepth = this.depthOf(...a);
    const bDepth = this.depthOf(...b);
    if (aDepth < NEAR && bDepth < NEAR) return 0;

    let from = a;
    let to = b;
    if (aDepth < NEAR) from = between(a, b, (NEAR - aDepth) / (bDepth - aDepth));
    if (bDepth < NEAR) to = between(a, b, (NEAR - aDepth) / (bDepth - aDepth));

    const [fromX, fromY] = this.onCanvas(from);
    const [toX, toY] = this.onCanvas(to);
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    return this.lens / ((Math.max(aDepth, NEAR) + Math.max(bDepth, NEAR)) / 2);
  }

  private lineTo(ctx: CanvasRenderingContext2D, point: Point3): void {
    const [x, y] = this.onCanvas(point);
    ctx.lineTo(x, y);
  }

  /** Canvas position of a point known to be in front of the camera. */
  private onCanvas([x, y, z]: Point3): [number, number] {
    const scale = this.lens / this.depthOf(x, y, z);
    const [across, above] = this.inView(x, y, z);
    return [this.width / 2 + across * scale, this.height / 2 - above * scale];
  }

  /** A point from the camera's point of view: metres to its right, and metres above its line of sight. */
  private inView(x: number, y: number, z: number): [number, number] {
    const dx = x - this.x;
    const dy = y - this.y;
    const dz = z - this.z;
    return [dot(this.right, dx, dy, dz), dot(this.up, dx, dy, dz)];
  }
}

/** How much of (x, y, z) lies along `direction`. */
function dot(direction: Point3, x: number, y: number, z: number): number {
  return direction[0] * x + direction[1] * y + direction[2] * z;
}

/** The point a share `t` of the way from `a` to `b`. */
export function between(a: Point3, b: Point3, t: number): Point3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
