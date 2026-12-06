import { Color, Float32BufferAttribute, type BufferGeometry } from 'three';

/** A shape given one colour all over, and moved to its place on its joint. */
export function paint(geometry: BufferGeometry, colour: string, x = 0, y = 0, z = 0): BufferGeometry {
  geometry.translate(x, y, z);
  const { r, g, b } = new Color(colour);
  const count = geometry.attributes.position.count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}

