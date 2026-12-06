import type { Object3D, Vector3 } from 'three';

/**
 * The simulation and the 3D picture name their directions differently.
 *
 *   simulation: x along the pitch, y across it (away from the main camera), z up
 *   picture:    x along the pitch, y up, z towards the main camera
 *
 * Everything that puts a simulated thing into the picture goes through
 * these, so the swap happens in one place.
 */

/** Moves an object to a position on the pitch. */
export function place(object: Object3D, x: number, y: number, z = 0): void {
  object.position.set(x, z, -y);
}

/** Sets a vector to a position on the pitch. */
export function toScene(out: Vector3, x: number, y: number, z = 0): Vector3 {
  return out.set(x, z, -y);
}
