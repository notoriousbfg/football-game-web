import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
} from 'three';
import { HALF_LENGTH, PITCH } from '../config';
import type { NetRipple } from '../render/netRipple';

/**
 * The two goals: a frame of posts and crossbar, and a net.
 *
 * The net is four sheets (roof, back and two sides), each divided into a
 * grid of points with a picture of netting stretched over it. When the ball
 * hits it, every point is moved by the same ripple the 2D game uses
 * (render/netRipple.ts), so the sheets bulge and swing.
 */

/** Sizes in metres. */
const POST_RADIUS = 0.06;
/** The net runs level from the bar for this far, then slopes down to this height at the back. */
const NET = { roofDepth: 0.7, backHeight: 1.5, spacing: 0.14, pointsPerSide: 12 } as const;

/** A point in the simulation's directions: along the pitch, across it, and up. */
type Point = readonly [x: number, y: number, z: number];

interface Sheet {
  end: number;
  /** Where each point of the grid is when the net hangs still. */
  rest: Point[];
  positions: BufferAttribute;
}

export class Goals {
  readonly group = new Group();
  private readonly sheets: Sheet[] = [];
  /** Whether any sheet is out of place and needs putting back once the ripple is over. */
  private moving = false;

  constructor(private readonly ripple: NetRipple) {
    const frame = new MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.35, metalness: 0.1 });
    const netting = new MeshBasicMaterial({
      map: netTexture(),
      transparent: true,
      side: DoubleSide,
      depthWrite: false,
    });

    const post = PITCH.goalWidth / 2;
    const bar = PITCH.goalHeight;
    for (const end of [-1, 1]) {
      const line = end * HALF_LENGTH;
      const back = line + end * PITCH.goalDepth;
      const roofEnd = line + end * NET.roofDepth;

      for (const side of [-1, 1]) this.group.add(rod(frame, [line, side * post, 0], [line, side * post, bar]));
      this.group.add(rod(frame, [line, -post, bar], [line, post, bar]));

      // Each sheet is named by its four corners, in order round its edge.
      const sheets: [Point, Point, Point, Point][] = [
        [[line, -post, bar], [line, post, bar], [roofEnd, post, bar], [roofEnd, -post, bar]],
        [[roofEnd, -post, bar], [roofEnd, post, bar], [back, post, NET.backHeight], [back, -post, NET.backHeight]],
        [[back, -post, NET.backHeight], [back, post, NET.backHeight], [back, post, 0], [back, -post, 0]],
      ];
      for (const side of [-1, 1]) {
        const y = side * post;
        sheets.push(
          [[line, y, bar], [roofEnd, y, bar], [roofEnd, y, 0], [line, y, 0]],
          [[roofEnd, y, bar], [back, y, NET.backHeight], [back, y, 0], [roofEnd, y, 0]],
        );
      }
      for (const corners of sheets) this.addSheet(end, corners, netting);
    }
  }

  /** Call once per frame, after the ripple has been updated. */
  update(): void {
    let moving = false;
    for (const sheet of this.sheets) {
      const rippling = this.ripple.isRippling(sheet.end);
      if (!rippling && !this.moving) continue;
      moving ||= rippling;
      sheet.rest.forEach((point, i) => {
        const [x, y, z] = rippling ? this.ripple.pointNow(point) : point;
        sheet.positions.setXYZ(i, x, z, -y);
      });
      sheet.positions.needsUpdate = true;
    }
    this.moving = moving;
  }

  /** One sheet of netting between four corners (a, b, c, d going round its edge). */
  private addSheet(end: number, [a, b, c, d]: [Point, Point, Point, Point], material: MeshBasicMaterial): void {
    const n = NET.pointsPerSide;
    const rest: Point[] = [];
    const uvs: number[] = [];
    const across = distance(a, b) / NET.spacing;
    const down = distance(b, c) / NET.spacing;

    for (let row = 0; row <= n; row++) {
      for (let column = 0; column <= n; column++) {
        const s = column / n;
        const t = row / n;
        // Blend along the top edge (a to b) and the bottom edge (d to c), then between the two.
        const top = mix(a, b, s);
        const bottom = mix(d, c, s);
        rest.push(mix(top, bottom, t));
        uvs.push(s * across, t * down);
      }
    }

    const triangles: number[] = [];
    for (let row = 0; row < n; row++) {
      for (let column = 0; column < n; column++) {
        const i = row * (n + 1) + column;
        triangles.push(i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1);
      }
    }

    const positions = new BufferAttribute(new Float32Array(rest.length * 3), 3);
    rest.forEach(([x, y, z], i) => positions.setXYZ(i, x, z, -y));
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', positions);
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(triangles);

    const mesh = new Mesh(geometry, material);
    // The points move, so don't let it be skipped as "off screen" by its resting shape.
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.sheets.push({ end, rest, positions });
  }
}

/** A round bar between two points: a post or the crossbar. */
function rod(material: MeshStandardMaterial, from: Point, to: Point): Mesh {
  const length = distance(from, to);
  const mesh = new Mesh(new CylinderGeometry(POST_RADIUS, POST_RADIUS, length + POST_RADIUS, 12), material);
  mesh.position.set((from[0] + to[0]) / 2, (from[2] + to[2]) / 2, -(from[1] + to[1]) / 2);
  // A cylinder is made standing up. The crossbar is the only rod that isn't: lay it across the goal.
  if (from[2] === to[2]) mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}

/** One square of netting: see-through, with a strand along two of its edges. Repeated across every sheet. */
function netTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillRect(0, 0, 32, 3);
  ctx.fillRect(0, 0, 3, 32);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function mix(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
