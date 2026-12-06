import { Color, Float32BufferAttribute, IcosahedronGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Ball } from '../sim/types';
import { toScene } from './space';

/** Drawn a touch bigger than a real ball (0.11 m), so it can be followed from the stand. */
const RADIUS = 0.13;
/** If the ball moves further than this between two frames it was put there (a kick-off, a replay), not kicked. */
const TELEPORT = 3;

const COLOURS = { leather: '#f4f4ee', patch: '#1d1f24' } as const;

/**
 * The ball: a white sphere with twelve dark patches, like a classic
 * football. It turns as it travels, by exactly as much as a ball rolling
 * that far would.
 */
export class BallModel {
  readonly mesh: Mesh;
  private readonly last = new Vector3();
  private readonly now = new Vector3();
  private readonly axis = new Vector3();

  constructor(private readonly ball: Ball) {
    this.mesh = new Mesh(patchedSphere(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
    this.mesh.castShadow = true;
    this.place(this.last);
  }

  update(): void {
    const { now, last, axis, mesh } = this;
    this.place(now);
    mesh.position.copy(now);

    // Roll: turn about the level axis square to the direction of travel.
    const moved = Math.hypot(now.x - last.x, now.z - last.z);
    if (moved > 0.0001 && moved < TELEPORT) {
      axis.set(now.z - last.z, 0, -(now.x - last.x)).normalize();
      mesh.rotateOnWorldAxis(axis, moved / RADIUS);
    }
    last.copy(now);
  }

  /** The simulation's position is the bottom of the ball; the sphere is placed by its middle. */
  private place(out: Vector3): void {
    const { pos } = this.ball;
    toScene(out, pos.x, pos.y, pos.z + RADIUS);
  }
}

/**
 * A sphere made of many small triangles, each corner coloured by whether
 * it is close to one of twelve evenly spread points (the corners of an
 * icosahedron, a twenty-sided die).
 */
function patchedSphere(): IcosahedronGeometry {
  const geometry = new IcosahedronGeometry(RADIUS, 5);
  const centres = new IcosahedronGeometry(1, 0).attributes.position;
  const positions = geometry.attributes.position;
  const colours = new Float32Array(positions.count * 3);
  const leather = new Color(COLOURS.leather);
  const patch = new Color(COLOURS.patch);
  const point = new Vector3();
  const centre = new Vector3();

  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).normalize();
    let closest = -1;
    for (let j = 0; j < centres.count; j++) {
      closest = Math.max(closest, point.dot(centre.fromBufferAttribute(centres, j).normalize()));
    }
    // `closest` is 1 at a patch's middle and falls away from it.
    const colour = closest > 0.925 ? patch : leather;
    colours.set([colour.r, colour.g, colour.b], i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}
