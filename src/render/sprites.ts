import type { Appearance } from '../sim/attributes';
import { headForwardOf, paintEndOn, paintSideOn, type Paints, type Shades } from './figure';
import { BOOT_COLOURS, COLOURS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, type Kit } from './palette';
import { addOutline, createCanvas, tone, type Context } from './pixels';
import { POSES } from './poses';

/**
 * Player sprites are painted from code and stored as small images (a sprite
 * atlas), so drawing a player during the game is a single image copy.
 * figure.ts does the painting and poses.ts lists the poses; this file turns
 * a kit and a player's looks into the full set of pictures for them.
 */

export { PLAYER_SPRITE } from './figure';
export { FRAME, RUN_FRAMES } from './poses';

export type Sprite = HTMLCanvasElement;

/**
 * Index into `PlayerSprites`: which way the body points on screen. The
 * first four are seen from the side, showing the face or the back of the
 * head. The last two are seen from straight behind and from straight in front.
 */
export const FACING = { frontRight: 0, frontLeft: 1, backRight: 2, backLeft: 3, away: 4, towards: 5 } as const;

/** A player within this angle of running straight away from the camera, or straight at it, is drawn end-on. */
const END_ON_WITHIN = Math.cos((40 * Math.PI) / 180);

/**
 * Which picture to use for a player in pose `frame`. `away` and `right` say
 * which way they face as the camera sees it: how much of it is away from
 * the camera, and how much to the right of the picture (each -1 to 1).
 */
export function facingFor(away: number, right: number, frame: number): number {
  if (Math.abs(away) >= END_ON_WITHIN && !POSES[frame].sideOnOnly) return away > 0 ? FACING.away : FACING.towards;
  if (away > 0) return right >= 0 ? FACING.backRight : FACING.backLeft;
  return right >= 0 ? FACING.frontRight : FACING.frontLeft;
}

/** Sprites for one player: [facing][frame], with the frames in the order of FRAME. */
export type PlayerSprites = Sprite[][];

function shadesOf(colour: string): Shades {
  return { light: tone(colour, 1.12), base: colour, dark: tone(colour, 0.76) };
}

const HEAD_FORWARD = POSES.map(headForwardOf);

/**
 * How far to the right of the player's spot on the pitch the middle of
 * their head is drawn, in sprite pixels, for one of their pictures. A
 * running player leans forward, so their head is not directly over their feet.
 */
export function headOffset(facing: number, frame: number): number {
  // Seen from the side the head is ahead of the feet, whichever way that is. End-on it is over them.
  const forward = facing === FACING.away || facing === FACING.towards ? 0 : HEAD_FORWARD[frame];
  const pointsLeft = facing === FACING.frontLeft || facing === FACING.backLeft;
  // The head is an odd number of pixels wide, so its middle is half a pixel along.
  return pointsLeft ? -forward - 0.5 : forward + 0.5;
}

export function createPlayerSprites(kit: Kit, look: Appearance, shirtNumber: number, isKeeper: boolean): PlayerSprites {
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
    gloves: isKeeper,
  };
  const sprites: PlayerSprites = [[], [], [], [], [], []];

  for (const pose of POSES) {
    const front = paintSideOn(paints, pose, false);
    const back = paintSideOn(paints, pose, true);
    sprites[FACING.frontRight].push(front);
    sprites[FACING.frontLeft].push(mirror(front));
    sprites[FACING.backRight].push(back);
    sprites[FACING.backLeft].push(mirror(back));
    sprites[FACING.away].push(paintEndOn(paints, pose, true, shirtNumber));
    sprites[FACING.towards].push(paintEndOn(paints, pose, false, shirtNumber));
  }
  return sprites;
}

function mirror(sprite: Sprite): Sprite {
  const [canvas, ctx] = createCanvas(sprite.width, sprite.height);
  ctx.scale(-1, 1);
  ctx.drawImage(sprite, -sprite.width, 0);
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
