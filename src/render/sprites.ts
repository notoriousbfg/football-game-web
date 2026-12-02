import type { Appearance } from '../sim/attributes';
import {
  BOOT_COLOURS,
  COLOURS,
  HAIR_COLOURS,
  HAIR_STYLES,
  SKIN_TONES,
  type HairStyle,
  type Kit,
} from './palette';
import { addOutline, createCanvas, dither, drawNumber, numberWidth, tone, type Context } from './pixels';

/**
 * Player sprites are painted from code once at start-up and stored as small
 * images (a sprite atlas). Drawing a player during the game is then a single
 * image copy.
 *
 * Figures are lit from the front: each material has a base colour, a
 * highlight and a shadow, with dithering where shadow meets base.
 */

export type Sprite = HTMLCanvasElement;

/** Size of one player image, and the point in it that sits on the player's pitch position. */
export const PLAYER_SPRITE = { width: 28, height: 46, anchorX: 14, anchorY: 44 } as const;

/** Empty rows left above the head in the design grid, for tall hair and the outline. */
const HEADROOM = 3;

/** Index into `PlayerSprites.frames`. */
export const FRAME = { idle: 0, run: 1, runFrames: 4, kick: 5, slide: 6, dive: 7, landed: 8 } as const;

/** Index into `PlayerSprites`: which way the body points on screen. */
export const FACING = { frontRight: 0, frontLeft: 1, backRight: 2, backLeft: 3 } as const;

/** Sprites for one player: [facing][frame]. */
export type PlayerSprites = Sprite[][];

interface Leg {
  /** Sideways swing in pixels, positive = forwards. */
  swing: number;
  /** How far the foot is off the ground, in pixels. */
  lift: number;
}

interface Pose {
  /** The leg further from the camera, then the nearer one. */
  legs: [Leg, Leg];
  /** Vertical offset of the far arm and the near arm. */
  arms: [number, number];
}

const POSES: Pose[] = [
  // idle
  { legs: [{ swing: 0, lift: 0 }, { swing: 0, lift: 0 }], arms: [0, 0] },
  // run cycle
  { legs: [{ swing: -3, lift: 3 }, { swing: 3, lift: 0 }], arms: [1, -1] },
  { legs: [{ swing: 1, lift: 1 }, { swing: -1, lift: 0 }], arms: [0, 0] },
  { legs: [{ swing: 3, lift: 0 }, { swing: -3, lift: 3 }], arms: [-1, 1] },
  { legs: [{ swing: -1, lift: 0 }, { swing: 1, lift: 1 }], arms: [0, 0] },
  // kick
  { legs: [{ swing: -2, lift: 0 }, { swing: 6, lift: 4 }], arms: [-1, 1] },
];

/** A base colour with its highlight and shadow. */
interface Shades {
  light: string;
  base: string;
  dark: string;
}

function shadesOf(colour: string): Shades {
  return { light: tone(colour, 1.12), base: colour, dark: tone(colour, 0.76) };
}

/** Every colour needed to paint one player. */
interface Paints {
  shirt: Shades;
  /** Null for a plain shirt. */
  stripes: Shades | null;
  shorts: Shades;
  socks: Shades;
  skin: Shades;
  hair: Shades;
  hairStyle: HairStyle;
  boots: Shades;
  trim: string;
  number: string;
}

export function createPlayerSprites(kit: Kit, look: Appearance, shirtNumber: number): PlayerSprites {
  // Unknown names in the squad file fall back to the first option rather than failing.
  const hairStyle = HAIR_STYLES.find((style) => style === look.hairStyle) ?? HAIR_STYLES[0];
  const paints: Paints = {
    shirt: shadesOf(kit.shirt),
    stripes: kit.stripes ? shadesOf(kit.stripes) : null,
    shorts: shadesOf(kit.shorts),
    socks: shadesOf(kit.socks),
    skin: shadesOf(SKIN_TONES[look.skin] ?? SKIN_TONES.fair),
    hair: shadesOf(HAIR_COLOURS[look.hair] ?? HAIR_COLOURS.black),
    hairStyle,
    boots: shadesOf(BOOT_COLOURS[look.boots] ?? BOOT_COLOURS.black),
    trim: kit.trim,
    number: kit.number,
  };
  const sprites: PlayerSprites = [[], [], [], []];

  for (const pose of POSES) {
    const front = paintPlayer(paints, pose, false);
    const back = paintPlayer(paints, pose, true);
    // The number goes on after mirroring, so it reads the right way round on both.
    sprites[FACING.frontRight].push(front);
    sprites[FACING.frontLeft].push(mirror(front));
    sprites[FACING.backRight].push(withNumber(back, shirtNumber, paints.number, 'right'));
    sprites[FACING.backLeft].push(withNumber(mirror(back), shirtNumber, paints.number, 'left'));
  }

  const slide = paintSlide(paints, false);
  const slideFromBehind = paintSlide(paints, true);
  sprites[FACING.frontRight].push(slide);
  sprites[FACING.frontLeft].push(mirror(slide));
  sprites[FACING.backRight].push(slideFromBehind);
  sprites[FACING.backLeft].push(mirror(slideFromBehind));

  // A keeper's dive: in the air, then stretched out on the grass.
  for (const paint of [paintDive, paintLanded]) {
    const front = paint(paints, false);
    const back = paint(paints, true);
    sprites[FACING.frontRight].push(front);
    sprites[FACING.frontLeft].push(mirror(front));
    sprites[FACING.backRight].push(back);
    sprites[FACING.backLeft].push(mirror(back));
  }

  return sprites;
}

/**
 * Starts a sprite and returns helpers that paint on a design grid 24 wide,
 * shifted in from the edges to leave room for the outline and for hair.
 */
function startSprite() {
  const [canvas, ctx] = createCanvas(PLAYER_SPRITE.width, PLAYER_SPRITE.height);
  const rect = (x: number, y: number, w: number, h: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x + 2, y + HEADROOM, w, h);
  };
  const mix = (x: number, y: number, w: number, h: number, a: string, b: string) =>
    dither(ctx, x + 2, y + HEADROOM, w, h, a, b);
  return { canvas, ctx, rect, mix };
}

/**
 * Paints one standing or running player facing right, either showing their
 * face or seen from behind.
 */
function paintPlayer(paints: Paints, pose: Pose, fromBehind: boolean): Sprite {
  const { canvas, ctx, rect, mix } = startSprite();
  const { shirt, shorts, socks, skin, boots } = paints;

  // --- Legs: thigh, sock with a trim band, boot. Feet rest on row 40. The far leg is in shadow.
  pose.legs.forEach((leg, index) => {
    const isFar = index === 0;
    const x = (isFar ? 8 : 12) + leg.swing;
    const top = 28;
    const length = 13 - leg.lift;
    const bootTop = top + length - 2;

    rect(x, top, 3, 4, isFar ? skin.dark : skin.base);
    if (!isFar) rect(x, top, 1, 4, skin.dark);

    rect(x, top + 4, 3, length - 6, isFar ? socks.dark : socks.base);
    if (!isFar) rect(x, top + 5, 1, length - 7, socks.dark);
    rect(x, top + 4, 3, 1, paints.trim);

    rect(x, bootTop, 4, 2, isFar ? boots.dark : boots.base);
    rect(x + 3, bootTop, 1, 1, boots.light);
  });

  // --- Shorts: shadow down the trailing side, dithered into the base colour.
  rect(7, 23, 9, 6, shorts.base);
  rect(7, 23, 2, 6, shorts.dark);
  mix(9, 23, 1, 6, shorts.dark, shorts.base);
  rect(7, 28, 9, 1, shorts.dark);
  rect(14, 23, 1, 5, paints.trim);
  rect(11, 27, 1, 2, shorts.dark);

  // --- Far arm, behind the body.
  const [farArm, nearArm] = pose.arms;
  rect(5, 12 + farArm, 2, 5, shirt.dark);
  rect(5, 17 + farArm, 2, 5, skin.dark);

  // --- Shirt: highlight across the shoulders, shadow down the trailing side and under the chest.
  rect(7, 11, 9, 12, shirt.base);
  rect(8, 11, 7, 1, shirt.light);
  rect(7, 11, 2, 12, shirt.dark);
  mix(9, 12, 1, 11, shirt.dark, shirt.base);
  mix(10, 20, 6, 2, shirt.base, shirt.dark);
  rect(7, 22, 9, 1, shirt.dark);

  // Vertical stripes over the top, darker where the shirt is in shadow.
  const { stripes } = paints;
  if (stripes) {
    rect(7, 12, 1, 11, stripes.dark);
    for (const x of [10, 14]) {
      rect(x, 12, 2, 9, stripes.base);
      rect(x, 21, 2, 2, stripes.dark);
    }
  }

  if (!fromBehind) {
    rect(10, 11, 4, 1, paints.trim);
    rect(11, 11, 2, 1, skin.base);
  }

  // --- Near arm, in front of the body.
  rect(15, 12 + nearArm, 3, 5, shirt.base);
  rect(15, 12 + nearArm, 3, 1, shirt.light);
  rect(15, 16 + nearArm, 3, 1, paints.trim);
  rect(15, 17 + nearArm, 2, 4, skin.base);
  rect(15, 21 + nearArm, 2, 1, skin.dark);

  // --- Head: a rounded block of skin, then the face or the back of the head, then hair.
  rect(10, 10, 3, 1, skin.dark);
  rect(9, 1, 5, 9, skin.base);
  rect(8, 2, 7, 7, skin.base);

  if (fromBehind) {
    rect(9, 8, 5, 1, skin.dark);
  } else {
    rect(11, 5, 1, 2, COLOURS.eye);
    rect(13, 5, 1, 2, COLOURS.eye);
    rect(12, 8, 2, 1, skin.dark);
    rect(9, 9, 5, 1, skin.dark);
    rect(8, 7, 1, 2, skin.dark);
  }
  paintHair(paints, fromBehind, rect, mix);

  addOutline(ctx, COLOURS.outline);
  return canvas;
}

type Rect = (x: number, y: number, w: number, h: number, colour: string) => void;
type Mix = (x: number, y: number, w: number, h: number, a: string, b: string) => void;

/**
 * Paints the hair on a head that occupies columns 8-14, rows 1-9 of the
 * design grid. The figure faces right, so the back of the head is on the left.
 */
function paintHair(paints: Paints, fromBehind: boolean, rect: Rect, mix: Mix): void {
  const { hair, hairStyle } = paints;

  /** Close-cropped hair over the top of the head: the base of most styles. */
  const cap = () => {
    rect(9, 1, 5, 1, hair.base);
    if (fromBehind) {
      rect(8, 2, 7, 6, hair.base);
      mix(8, 6, 7, 2, hair.base, hair.dark);
    } else {
      rect(8, 2, 7, 2, hair.base);
      rect(8, 4, 2, 3, hair.base);
    }
    rect(11, 1, 2, 1, hair.light);
  };

  switch (hairStyle) {
    case 'short':
      cap();
      break;

    case 'bald':
      // Just a shine on the scalp.
      rect(11, 1, 2, 1, paints.skin.light);
      break;

    case 'afro':
      cap();
      rect(8, -1, 7, 2, hair.base);
      rect(7, 0, 9, 4, hair.base);
      rect(7, 4, 2, 2, hair.base);
      if (fromBehind) rect(13, 4, 3, 2, hair.base);
      mix(7, 0, 2, 4, hair.base, hair.dark);
      rect(11, -1, 3, 1, hair.light);
      break;

    case 'long':
      cap();
      // Down past the collar at the back.
      if (fromBehind) {
        rect(8, 7, 7, 5, hair.base);
        mix(8, 10, 7, 2, hair.base, hair.dark);
      } else {
        rect(7, 3, 2, 9, hair.base);
        rect(7, 9, 2, 3, hair.dark);
      }
      break;

    case 'mohawk':
      // Shaved sides with a strip standing up along the middle.
      if (fromBehind) {
        rect(10, -1, 3, 9, hair.base);
        rect(11, -1, 1, 3, hair.light);
      } else {
        rect(9, -1, 5, 3, hair.base);
        rect(8, 1, 2, 2, hair.base);
        rect(11, -1, 2, 1, hair.light);
      }
      break;
  }
}

/** Paints a player on the ground mid-slide or mid-dive, leading leg stretched out to the right. */
function paintSlide(paints: Paints, fromBehind: boolean): Sprite {
  const { canvas, ctx, rect, mix } = startSprite();
  const { shirt, shorts, socks, skin, hair, boots } = paints;
  const hasHair = paints.hairStyle !== 'bald';

  // Trailing leg tucked up, leading leg along the ground.
  rect(12, 32, 6, 3, socks.dark);
  rect(17, 31, 3, 3, boots.dark);
  rect(12, 37, 3, 3, skin.base);
  rect(15, 37, 6, 3, socks.base);
  rect(15, 37, 1, 3, paints.trim);
  rect(20, 36, 3, 4, boots.base);
  rect(22, 36, 1, 1, boots.light);

  rect(8, 33, 6, 7, shorts.base);
  rect(8, 38, 6, 2, shorts.dark);
  mix(8, 37, 6, 1, shorts.base, shorts.dark);

  // Torso leaning back, one hand on the turf behind.
  rect(3, 27, 7, 11, shirt.base);
  rect(4, 27, 5, 1, shirt.light);
  rect(3, 36, 7, 2, shirt.dark);
  mix(3, 35, 7, 1, shirt.base, shirt.dark);
  rect(1, 33, 2, 6, skin.base);
  rect(1, 38, 2, 1, skin.dark);

  rect(3, 18, 5, 9, skin.base);
  rect(2, 19, 7, 7, skin.base);
  if (hasHair) {
    rect(3, 18, 5, 1, hair.base);
    rect(2, 19, 7, fromBehind ? 6 : 2, hair.base);
  }
  if (!fromBehind) {
    rect(5, 22, 1, 2, COLOURS.eye);
    rect(7, 22, 1, 2, COLOURS.eye);
  }

  addOutline(ctx, COLOURS.outline);
  return canvas;
}

/**
 * Paints a goalkeeper in mid-dive, flying up and to the right: boots low on
 * the left, body rising, both gloves reaching for the top corner. The
 * renderer lifts the whole picture off the grass by the height of the dive.
 */
function paintDive(paints: Paints, fromBehind: boolean): Sprite {
  const { canvas, ctx, rect, mix } = startSprite();
  const { shirt, shorts, socks, skin, hair, boots } = paints;

  // Trailing leg, lower and further back, in shadow.
  rect(0, 37, 3, 3, boots.dark);
  rect(2, 36, 4, 3, socks.dark);
  rect(5, 35, 3, 3, skin.dark);

  // Leading leg, bent a little at the knee.
  rect(2, 33, 3, 3, boots.base);
  rect(2, 33, 1, 1, boots.light);
  rect(4, 32, 4, 3, socks.base);
  rect(4, 32, 1, 3, paints.trim);
  rect(7, 31, 3, 4, skin.base);

  // Hips, then the body climbing a step at a time.
  rect(9, 29, 4, 7, shorts.base);
  rect(9, 34, 4, 2, shorts.dark);
  rect(12, 27, 3, 8, shirt.base);
  rect(14, 25, 3, 8, shirt.base);
  rect(16, 23, 2, 8, shirt.base);
  rect(12, 27, 3, 1, shirt.light);
  rect(14, 25, 3, 1, shirt.light);
  rect(16, 23, 2, 1, shirt.light);
  rect(12, 33, 3, 2, shirt.dark);
  rect(14, 31, 3, 2, shirt.dark);
  mix(16, 29, 2, 2, shirt.base, shirt.dark);

  // Head tucked between the arms.
  rect(17, 18, 5, 6, skin.base);
  if (paints.hairStyle !== 'bald') {
    rect(17, 18, 5, 2, hair.base);
    rect(17, 18, fromBehind ? 5 : 2, fromBehind ? 5 : 4, hair.base);
  }
  if (!fromBehind) rect(20, 21, 1, 2, COLOURS.eye);

  // Both arms at full stretch, the far one in shadow, gloves on the end.
  rect(18, 24, 3, 2, shirt.dark);
  rect(20, 22, 3, 2, skin.dark);
  rect(22, 19, 3, 3, COLOURS.gloveShade);
  rect(18, 16, 2, 2, shirt.base);
  rect(20, 14, 2, 3, skin.base);
  rect(22, 11, 3, 4, COLOURS.glove);

  addOutline(ctx, COLOURS.outline);
  return canvas;
}

/**
 * Paints a goalkeeper after the dive, or diving low: stretched flat along
 * the grass, gloves leading to the right.
 */
function paintLanded(paints: Paints, fromBehind: boolean): Sprite {
  const { canvas, ctx, rect, mix } = startSprite();
  const { shirt, shorts, socks, skin, hair, boots } = paints;

  // Legs trailing out behind, one drawn above the other.
  rect(0, 33, 3, 3, boots.dark);
  rect(2, 33, 5, 3, socks.dark);
  rect(0, 37, 3, 3, boots.base);
  rect(2, 37, 5, 3, socks.base);
  rect(2, 37, 1, 3, paints.trim);
  rect(6, 34, 3, 6, skin.base);

  rect(8, 33, 4, 7, shorts.base);
  rect(8, 38, 4, 2, shorts.dark);

  rect(11, 32, 7, 8, shirt.base);
  rect(11, 32, 7, 1, shirt.light);
  rect(11, 38, 7, 2, shirt.dark);
  mix(11, 37, 7, 1, shirt.base, shirt.dark);

  // Head, with both arms reaching past it.
  rect(17, 33, 5, 6, skin.base);
  if (paints.hairStyle !== 'bald') {
    rect(17, 33, 5, 2, hair.base);
    rect(17, 33, fromBehind ? 5 : 2, fromBehind ? 6 : 4, hair.base);
  }
  if (!fromBehind) rect(20, 36, 1, 2, COLOURS.eye);
  rect(15, 30, 4, 2, shirt.base);
  rect(19, 30, 3, 2, skin.base);
  rect(22, 29, 3, 4, COLOURS.glove);

  addOutline(ctx, COLOURS.outline);
  return canvas;
}

function mirror(sprite: Sprite): Sprite {
  const [canvas, ctx] = createCanvas(sprite.width, sprite.height);
  ctx.scale(-1, 1);
  ctx.drawImage(sprite, -sprite.width, 0);
  return canvas;
}

/** Returns a copy of a from-behind sprite with the shirt number on its back. */
function withNumber(sprite: Sprite, shirtNumber: number, colour: string, facing: 'left' | 'right'): Sprite {
  const [canvas, ctx] = createCanvas(sprite.width, sprite.height);
  ctx.drawImage(sprite, 0, 0);

  // The back is slightly off-centre in the image, on opposite sides for the two facings.
  const width = numberWidth(shirtNumber);
  const middle = PLAYER_SPRITE.width / 2;
  const left = facing === 'right' ? middle - Math.ceil(width / 2) : middle - Math.floor(width / 2);
  ctx.fillStyle = colour;
  drawNumber(ctx, shirtNumber, left, 14 + HEADROOM);
  return canvas;
}

/** The ball: a shaded 5x5 disc plus its outline. */
export function createBallSprite(): Sprite {
  const [canvas, ctx] = createCanvas(7, 7);
  ctx.fillStyle = COLOURS.ball;
  ctx.fillRect(2, 1, 3, 5);
  ctx.fillRect(1, 2, 5, 3);
  ctx.fillStyle = COLOURS.ballShade;
  ctx.fillRect(4, 5, 1, 1);
  ctx.fillRect(5, 4, 1, 1);
  ctx.fillRect(4, 4, 1, 1);
  ctx.fillStyle = COLOURS.ballPatch;
  ctx.fillRect(3, 3, 1, 1);
  ctx.fillRect(2, 1, 1, 1);
  ctx.fillRect(1, 4, 1, 1);
  ctx.fillRect(5, 2, 1, 1);
  addOutline(ctx, COLOURS.outline);
  return canvas;
}

/** The marker that floats above a star player's head. Each string is one row of pixels. */
const STAR_ROWS = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];

export function createStarSprite(): Sprite {
  const [canvas, ctx] = createCanvas(STAR_ROWS[0].length + 2, STAR_ROWS.length + 2);
  ctx.fillStyle = COLOURS.star;
  STAR_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  });
  addOutline(ctx, COLOURS.outline);
  return canvas;
}

/** A soft-cornered dark oval drawn on the grass under players and the ball. */
export function createShadowSprite(width: number, height: number): Sprite {
  const [canvas, ctx] = createCanvas(width, height);
  ctx.fillStyle = COLOURS.shadow;
  fillEllipse(ctx, width, height);
  return canvas;
}

/** A ring drawn on the grass: under the player you control, and around a pass target. */
export function createRingSprite(width: number, height: number, colour: string): Sprite {
  const [canvas, ctx] = createCanvas(width, height);
  ctx.fillStyle = colour;
  fillEllipse(ctx, width, height);
  // Hollow it out to leave a ring.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  ctx.translate(3, 2);
  fillEllipse(ctx, width - 6, height - 4);
  return canvas;
}

/** Fills an ellipse row by row so its edge stays hard. */
function fillEllipse(ctx: Context, width: number, height: number): void {
  for (let row = 0; row < height; row++) {
    const fromCentre = ((row + 0.5) / height) * 2 - 1;
    const rowWidth = Math.round(width * Math.sqrt(1 - fromCentre * fromCentre));
    ctx.fillRect(Math.floor((width - rowWidth) / 2), row, rowWidth, 1);
  }
}
