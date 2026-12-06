import { HALF_LENGTH, PITCH } from '../config';
import type { World } from '../sim/types';

type Point3 = readonly [x: number, y: number, z: number];

/** How the net moves when the ball hits it. Distances in metres, times in seconds. */
const RIPPLE = {
  /** The ball has hit the net once it is this share of the way to the back of the goal. */
  hitDepth: 0.5,
  /** How far the net is pushed back where the ball hits it, */
  push: 0.7,
  /** how far from there the bulge spreads, */
  spread: 1.8,
  /** how fast the wave travels outwards across the net, and how many times a second it swings, */
  waveSpeed: 5,
  swingsPerSecond: 2.4,
  /** and how long it takes to die away: it loses about two thirds of its size in each `fade`. */
  fade: 0.45,
  duration: 2,
  /** Each strand of netting is drawn as this many straight pieces while the net is moving. */
  pieces: 7,
} as const;

/**
 * Makes the net bulge and ripple when the ball flies into it.
 *
 * It watches the ball. The moment it gets deep inside a goal, that goal's
 * net is pushed back where the ball hit, and the bulge swings back and
 * forth as a wave spreading out from that spot until it dies away. The
 * netting is fixed to the posts and bar, so it moves most at the back.
 *
 * Both views of the pitch draw their nets through `strandPoints`, which
 * bends a straight strand to follow the ripple.
 */
export class NetRipple {
  /** Which goal is rippling: +1 or -1, as for attackDirection. 0 if neither is. */
  private end = 0;
  private hitY = 0;
  private hitZ = 0;
  private startedAt = 0;
  private now = 0;
  private wasInNet = false;

  /** Call once per frame, before drawing. */
  update(world: World): void {
    this.now = performance.now() / 1000;
    const { pos } = world.ball;

    const depth = Math.abs(pos.x) - HALF_LENGTH;
    const inNet =
      depth >= PITCH.goalDepth * RIPPLE.hitDepth &&
      Math.abs(pos.y) <= PITCH.goalWidth / 2 &&
      pos.z <= PITCH.goalHeight;
    if (inNet && !this.wasInNet) {
      this.end = Math.sign(pos.x);
      this.hitY = pos.y;
      this.hitZ = pos.z;
      this.startedAt = this.now;
    }
    this.wasInNet = inNet;

    if (this.now - this.startedAt > RIPPLE.duration) this.end = 0;
  }

  /**
   * The points to draw one strand of netting through, from `from` to `to`
   * in the goal at `end`: just the two ends while the net is still, and a
   * run of points bent by the ripple while it is moving.
   */
  strandPoints(end: number, from: Point3, to: Point3): Point3[] {
    if (end !== this.end) return [from, to];

    const points: Point3[] = [];
    for (let i = 0; i <= RIPPLE.pieces; i++) {
      const t = i / RIPPLE.pieces;
      points.push(
        this.moved([
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t,
        ]),
      );
    }
    return points;
  }

  /** Is the net of the goal at `end` moving right now? */
  isRippling(end: number): boolean {
    return end === this.end;
  }

  /** Where a point of the rippling net is right now (for the 3D picture, which moves every point of its net). */
  pointNow(point: Point3): Point3 {
    return this.moved(point);
  }

  /** Where a point of the netting is right now. */
  private moved(point: Point3): Point3 {
    const [x, y, z] = point;
    const age = this.now - this.startedAt;

    // Fixed at the goal line, free at the back.
    const slack = Math.min(1, Math.max(0, (Math.abs(x) - HALF_LENGTH) / PITCH.goalDepth));
    const fromHit = Math.hypot(y - this.hitY, z - this.hitZ);
    // The wave hasn't got this far out yet.
    const arrivedFor = age - fromHit / RIPPLE.waveSpeed;
    if (slack === 0 || arrivedFor < 0) return point;

    const size = RIPPLE.push * slack * Math.exp(-((fromHit / RIPPLE.spread) ** 2)) * Math.exp(-age / RIPPLE.fade);
    const swing = size * Math.cos(arrivedFor * RIPPLE.swingsPerSecond * Math.PI * 2);

    // Mostly straight back, with some lift and sideways give so that it shows from every angle.
    return [x + this.end * swing, y + Math.sign(y - this.hitY) * swing * 0.45, z + swing * 0.5];
  }
}
