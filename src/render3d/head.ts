import { BoxGeometry, CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { paint } from './shapes';
import { randomFrom } from './style';

/**
 * Heads: a face, and something on top of it.
 *
 * The squad data gives each player one of five hairstyles, and most are
 * simply "short". That was plenty for a few pixels of hair, but in 3D it
 * made nearly everyone look alike. So here each of those five is a family
 * of cuts (CUTS below), and which one of the family a player gets, and
 * whether they have a beard, is worked out from their name: the same every
 * match, with nothing extra to save.
 *
 * Everything is built round a head whose middle is at 0, 0, 0, facing
 * along +x, with +y up.
 */

/** Radius of the skull, in metres. */
export const HEAD_RADIUS = 0.1;
const r = HEAD_RADIUS;
const DARK = '#17181c';

/** A hairstyle: given the hair colour, the shapes that make it. */
type Cut = (colour: string) => BufferGeometry[];

/** The cuts in each of the squad data's five hairstyles. A cut listed twice is twice as common. */
const CUTS: Record<string, Cut[]> = {
  short: [crop, crop, buzz, buzz, quiff, sideParting, curls, flatTop, fringe],
  long: [shoulderLength, ponytail, topKnot, dreadlocks, headband],
  afro: [afro, afro, curls],
  mohawk: [mohawk, mohawk, fauxHawk],
  bald: [() => []],
};

/** Share of players with a full beard, and with just a moustache. The rest are clean-shaven. */
const BEARDS = { beard: 0.24, moustache: 0.06 } as const;

/** Every shape of a player's head, coloured. */
export function headPieces(skin: string, hair: string, style: string, name: string): BufferGeometry[] {
  const random = randomFrom(name);
  const cuts = CUTS[style] ?? CUTS.short;
  const cut = cuts[Math.floor(random() * cuts.length)];
  const whiskers = random();

  const pieces = [
    paint(new SphereGeometry(r, 20, 16).scale(1.02, 1.1, 0.9), skin, 0, 0.01, 0),
    // The jaw and chin, set forward and low.
    paint(new SphereGeometry(r * 0.8, 14, 10).scale(1, 0.9, 0.95), skin, 0.026, -0.042, 0),
    paint(new SphereGeometry(0.016, 8, 6).scale(1, 1.5, 0.85), skin, r, -0.008, 0),
    ...bothSides((side) => paint(new SphereGeometry(0.022, 8, 6).scale(0.6, 1.2, 0.5), skin, -0.005, -0.005, side * r * 0.9)),
    ...bothSides((side) => paint(new SphereGeometry(0.011, 6, 5), DARK, r * 0.93, 0.022, side * 0.034)),
    // Eyebrows, in the hair colour.
    ...bothSides((side) => paint(new BoxGeometry(0.012, 0.008, 0.034), hair, r * 0.95, 0.046, side * 0.034)),
    ...cut(hair),
  ];
  if (whiskers < BEARDS.beard) pieces.push(...beard(hair));
  else if (whiskers < BEARDS.beard + BEARDS.moustache) pieces.push(moustache(hair));
  return pieces;
}

/** Makes the same shape on the right and the left of the head. */
function bothSides(make: (side: number) => BufferGeometry): BufferGeometry[] {
  return [make(1), make(-1)];
}

/**
 * A cap of hair over the top and back of the head, leaving the face clear.
 * `size` is how thick it is (1 would be painted on the skull); `reach` is
 * how far down the head it comes (0.5 is to the ears).
 */
function cap(colour: string, size: number, reach = 0.56): BufferGeometry {
  return paint(
    new SphereGeometry(r * size, 20, 12, 0, Math.PI * 2, 0, Math.PI * reach).scale(1.02, 1.1, 0.92).rotateZ(0.55),
    colour,
    -0.004,
    0.014,
    0,
  );
}

/** A lump of hair: a ball squashed to `[long, tall, wide]` times its radius. */
function tuft(colour: string, radius: number, squash: [number, number, number], x: number, y: number, z: number): BufferGeometry {
  return paint(new SphereGeometry(radius, 12, 10).scale(...squash), colour, x, y, z);
}

// ---- Short cuts ----

function crop(colour: string): BufferGeometry[] {
  return [cap(colour, 1.06)];
}

/** Clipped close all over. */
function buzz(colour: string): BufferGeometry[] {
  return [cap(colour, 1.022, 0.5)];
}

/** Short at the sides, swept up at the front. */
function quiff(colour: string): BufferGeometry[] {
  return [cap(colour, 1.04, 0.5), tuft(colour, 0.06, [1.25, 0.75, 0.95], 0.045, r * 1.02, 0)];
}

/** Combed over to one side. */
function sideParting(colour: string): BufferGeometry[] {
  return [cap(colour, 1.05), tuft(colour, 0.075, [1.2, 0.5, 0.85], 0.012, r * 1.0, 0.028)];
}

/** A mop of tight curls on top. */
function curls(colour: string): BufferGeometry[] {
  const pieces = [cap(colour, 1.05, 0.5)];
  // One ring of curls round the crown and a smaller one inside it.
  for (const [count, out, up] of [[9, 0.07, 0.085], [5, 0.035, 0.115]] as const) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      pieces.push(tuft(colour, 0.034, [1, 1, 1], Math.cos(angle) * out - 0.008, up, Math.sin(angle) * out * 0.9));
    }
  }
  return pieces;
}

/** Cut level across the top. */
function flatTop(colour: string): BufferGeometry[] {
  return [cap(colour, 1.035, 0.5), paint(new CylinderGeometry(0.082, 0.09, 0.05, 14).scale(1, 1, 0.9), colour, -0.004, r * 1.07, 0)];
}

/** Longer on top, falling forward over the forehead. */
function fringe(colour: string): BufferGeometry[] {
  return [cap(colour, 1.07, 0.58), tuft(colour, 0.06, [0.7, 0.42, 1.25], r * 0.78, 0.074, 0)];
}

// ---- Long hair ----

function shoulderLength(colour: string): BufferGeometry[] {
  return [cap(colour, 1.09, 0.6), tuft(colour, 0.085, [0.7, 1.5, 1.05], -0.075, -0.07, 0)];
}

function ponytail(colour: string): BufferGeometry[] {
  return [
    cap(colour, 1.05),
    tuft(colour, 0.03, [1, 1, 1], -0.115, 0.03, 0),
    paint(new CapsuleGeometry(0.024, 0.13, 4, 8).rotateZ(-0.35), colour, -0.15, -0.045, 0),
  ];
}

/** Tied up in a knot on the crown. */
function topKnot(colour: string): BufferGeometry[] {
  return [cap(colour, 1.035, 0.52), tuft(colour, 0.042, [1, 0.9, 1], -0.05, r * 1.22, 0)];
}

function dreadlocks(colour: string): BufferGeometry[] {
  const pieces = [cap(colour, 1.08, 0.55)];
  // A curtain of locks hanging from ear to ear round the back.
  const locks = 11;
  for (let i = 0; i < locks; i++) {
    const angle = Math.PI * (0.42 + (1.16 * i) / (locks - 1));
    const long = 0.13 + 0.05 * ((i * 7) % 3);
    pieces.push(paint(new CapsuleGeometry(0.016, long, 3, 6), colour, Math.cos(angle) * r * 0.98, -long / 2 + 0.03, Math.sin(angle) * r * 0.9));
  }
  return pieces;
}

/** Long hair held back off the face by a band. */
function headband(colour: string): BufferGeometry[] {
  const band = new TorusGeometry(r * 0.99, 0.011, 6, 20).rotateX(Math.PI / 2).scale(1.04, 1, 0.93).rotateZ(0.3);
  return [...shoulderLength(colour), paint(band, '#f1efe6', 0, 0.045, 0)];
}

// ---- The rest ----

function afro(colour: string): BufferGeometry[] {
  return [tuft(colour, r * 1.36, [1, 1, 0.95], -0.03, 0.06, 0)];
}

/** A ridge of hair from front to back, the sides shaved. */
function mohawk(colour: string): BufferGeometry[] {
  return [tuft(colour, 0.1, [1.05, 0.6, 0.2], -0.012, r * 1.08, 0)];
}

/** A mohawk for the cautious: the ridge, but with short hair at the sides. */
function fauxHawk(colour: string): BufferGeometry[] {
  return [cap(colour, 1.025, 0.5), tuft(colour, 0.095, [1.05, 0.5, 0.32], -0.005, r * 1.05, 0)];
}

/** A beard: hair over the jaw and chin, with a moustache to join it up. */
function beard(colour: string): BufferGeometry[] {
  // The lower half of a ball a little bigger than the jaw.
  const jaw = new SphereGeometry(r * 0.84, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5).scale(1.02, 0.95, 0.97);
  return [paint(jaw, colour, 0.027, -0.05, 0), moustache(colour)];
}

function moustache(colour: string): BufferGeometry {
  return paint(new BoxGeometry(0.014, 0.012, 0.05), colour, r * 0.98, -0.036, 0);
}
