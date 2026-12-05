import { COLOURS, type HairStyle } from './palette';
import { addOutline, createCanvas, drawNumber, numberWidth, type Context } from './pixels';
import type { Limb, Pose } from './poses';

/**
 * Paints a player in a pose (see poses.ts).
 *
 * The pose's angles are turned into the positions of the joints, and each
 * part of the body is then painted as a thick line between two joints: far
 * arm and leg first, in shadow, then the body and head, then the near leg
 * and arm on top. Everything is still hard-edged pixels with an outline.
 *
 * Positions here are in "figure" pixels: x forwards from the player's spot
 * on the pitch, y upwards from the grass.
 */

/** Size of one player image, and the point in it that sits on the player's pitch position. */
export const PLAYER_SPRITE = { width: 60, height: 58, anchorX: 30, anchorY: 55 } as const;

/** Lengths and widths of the parts of the body, in pixels. A standing player is about 40 tall. */
const BODY = {
  thigh: 8,
  shin: 9,
  thighWidth: 4,
  shinWidth: 3,
  foot: 4,
  footHeight: 2,
  torso: 12,
  torsoWidth: 8,
  upperArm: 7,
  forearm: 7,
  armWidth: 3,
  hand: 2,
  glove: 4,
  /** From the shoulders to the middle of the head, and the size of the head. */
  neck: 5,
  headWidth: 7,
  headHeight: 8,
  /** How far up the thigh the shorts come, and how far down the upper arm the sleeve. */
  shortsLeg: 4,
  sleeve: 4,
} as const;

/** A base colour with its highlight and shadow. */
export interface Shades {
  light: string;
  base: string;
  dark: string;
}

/** Every colour needed to paint one player. */
export interface Paints {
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
  /** Goalkeepers wear gloves and long sleeves. */
  gloves: boolean;
}

interface Point {
  x: number;
  y: number;
}

/** Where every joint is for a pose. */
interface Skeleton {
  hip: Point;
  shoulder: Point;
  head: Point;
  near: LimbJoints;
  far: LimbJoints;
}

interface LimbJoints {
  elbow: Point;
  hand: Point;
  knee: Point;
  ankle: Point;
  toe: Point;
}

const DEGREES = Math.PI / 180;

/** A step of `length` in the direction a limb at `angle` points (0 = down, 90 = forwards). */
function along(from: Point, angle: number, length: number): Point {
  return { x: from.x + Math.sin(angle * DEGREES) * length, y: from.y - Math.cos(angle * DEGREES) * length };
}

function limbJoints(pose: Pose, shoulder: Point, hip: Point, arm: Limb, leg: Limb): LimbJoints {
  const elbow = along(shoulder, arm[0], BODY.upperArm);
  const hand = along(elbow, arm[1], BODY.forearm);
  const knee = along(hip, leg[0], BODY.thigh);
  const ankle = along(knee, leg[1], BODY.shin);
  // Feet stick out at right angles to the shin, unless the toes are pointed.
  const toe = along(ankle, leg[1] + (pose.pointedToes ? 25 : 90), BODY.foot);
  return { elbow, hand, knee, ankle, toe };
}

/** Works out the joints, then moves the whole figure so that its lowest point is `lift` above the grass. */
function skeletonOf(pose: Pose): Skeleton {
  const hip = { x: pose.shift ?? 0, y: 0 };
  // The torso and head are measured from upright, which is 180 for a limb.
  const shoulder = along(hip, 180 - pose.torso, BODY.torso);
  const head = along(shoulder, 180 - pose.head, BODY.neck);
  const skeleton: Skeleton = {
    hip,
    shoulder,
    head,
    near: limbJoints(pose, shoulder, hip, pose.nearArm, pose.nearLeg),
    far: limbJoints(pose, shoulder, hip, pose.farArm, pose.farLeg),
  };

  const half = BODY.torsoWidth / 2;
  let lowest = Math.min(hip.y - half, shoulder.y - half, head.y - BODY.headHeight / 2);
  for (const limb of [skeleton.near, skeleton.far]) {
    lowest = Math.min(lowest, limb.ankle.y - BODY.footHeight, limb.toe.y - 1, limb.hand.y - 1, limb.knee.y - 2);
  }
  const raise = (pose.lift ?? 0) - lowest;
  for (const point of pointsOf(skeleton)) point.y += raise;
  return skeleton;
}

function pointsOf(skeleton: Skeleton): Point[] {
  const { near, far } = skeleton;
  const limbs = [near, far].flatMap((limb) => [limb.elbow, limb.hand, limb.knee, limb.ankle, limb.toe]);
  return [skeleton.hip, skeleton.shoulder, skeleton.head, ...limbs];
}

/**
 * Which colour a pixel of a body part gets. `along` runs from 0 at the
 * start of the part to its length at the end; `across` from -1 on its
 * underside (or trailing side) to 1 on its upper side.
 */
type Colouring = (along: number, across: number) => string;

/**
 * Fills every pixel within half of `width` of the line from `from` to `to`:
 * a thick line with square pixels and no smoothing.
 */
function paintPart(ctx: Context, from: Point, to: Point, width: number, colourOf: Colouring): void {
  const lineX = to.x - from.x;
  const lineY = to.y - from.y;
  const length = Math.hypot(lineX, lineY) || 1;
  const unitX = lineX / length;
  const unitY = lineY / length;
  // "Across" points to the lit side: up, or forwards for a part that is upright.
  let acrossX = -unitY;
  let acrossY = unitX;
  if (acrossY < -0.3 || (Math.abs(acrossY) <= 0.3 && acrossX < 0)) {
    acrossX = -acrossX;
    acrossY = -acrossY;
  }

  const half = width / 2;
  const left = Math.floor(Math.min(from.x, to.x) - half);
  const right = Math.ceil(Math.max(from.x, to.x) + half);
  const bottom = Math.floor(Math.min(from.y, to.y) - half);
  const top = Math.ceil(Math.max(from.y, to.y) + half);

  for (let y = bottom; y <= top; y++) {
    for (let x = left; x <= right; x++) {
      // The middle of this pixel, measured along and across the line.
      const offsetX = x + 0.5 - from.x;
      const offsetY = y + 0.5 - from.y;
      const alongLine = offsetX * unitX + offsetY * unitY;
      const across = offsetX * acrossX + offsetY * acrossY;
      if (alongLine < -0.5 || alongLine > length + 0.5 || Math.abs(across) > half) continue;
      ctx.fillStyle = colourOf(alongLine, across / half);
      plot(ctx, x, y, 1, 1);
    }
  }
}

/** Fills a block given in figure pixels (x forwards, y up, from its bottom-left corner). */
function plot(ctx: Context, x: number, y: number, width: number, height: number): void {
  ctx.fillRect(PLAYER_SPRITE.anchorX + x, PLAYER_SPRITE.anchorY - y - height, width, height);
}

/** Shaded along its underside, plain elsewhere. `inShadow` is for the arm and leg on the far side. */
function shaded(shades: Shades, inShadow: boolean): Colouring {
  return (_, across) => (inShadow || across < -0.45 ? shades.dark : shades.base);
}

/** How far forward of the player's spot on the pitch the middle of their head is in `pose`, in pixels. */
export function headForwardOf(pose: Pose): number {
  return skeletonOf(pose).head.x;
}

/** Paints a player in `pose` seen from the side, facing right, either showing their face or the back of their head. */
export function paintSideOn(paints: Paints, pose: Pose, fromBehind: boolean): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(PLAYER_SPRITE.width, PLAYER_SPRITE.height);
  const skeleton = skeletonOf(pose);
  const { hip, shoulder, near, far } = skeleton;

  paintArm(ctx, paints, shoulder, far.elbow, far.hand, true);
  paintLeg(ctx, paints, hip, far.knee, far.ankle, true);
  paintBoot(ctx, paints, far.ankle, far.toe, true);
  paintLeg(ctx, paints, hip, near.knee, near.ankle, false);
  paintBoot(ctx, paints, near.ankle, near.toe, false);
  paintTorso(ctx, paints, hip, shoulder, BODY.torsoWidth, fromBehind);
  paintHead(ctx, paints, skeleton.head, Math.abs(pose.head) > 50, fromBehind, false);
  paintArm(ctx, paints, shoulder, near.elbow, near.hand, false);

  addOutline(ctx, COLOURS.outline);
  return canvas;
}

/** How far either side of the middle the hips, shoulders and hands are when a player is seen from behind or in front. */
const HALF = { hips: 2.5, shoulders: 5, hands: 6.5, torsoWidth: 10 } as const;

/**
 * Paints a player in `pose` seen from straight behind (with their number on
 * their back) or from straight in front.
 *
 * It is the same skeleton turned through a right angle: every joint keeps
 * its height, and is placed to the left or right by which side of the body
 * it is on. A leg swung forwards or back therefore looks shorter, as it
 * would, and the foot comes up off the ground.
 */
export function paintEndOn(paints: Paints, pose: Pose, fromBehind: boolean, shirtNumber: number): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(PLAYER_SPRITE.width, PLAYER_SPRITE.height);
  const skeleton = skeletonOf(pose);
  const hip = { x: 0, y: skeleton.hip.y };
  const shoulder = { x: 0, y: skeleton.shoulder.y };

  // Seen from behind, their near side is on the right of the picture. From in front it is on the left.
  const nearSide = fromBehind ? 1 : -1;
  const sides: [LimbJoints, number][] = [
    [skeleton.far, -nearSide],
    [skeleton.near, nearSide],
  ];
  const at = (side: number, half: number, joint: Point): Point => ({ x: side * half, y: joint.y });
  // Is this joint on the camera's side of the body? Those parts are painted last.
  const inFront = (joint: Point) => (joint.x > skeleton.hip.x) !== fromBehind;

  const paintArmOn = ([limb, side]: [LimbJoints, number]) => {
    const top = at(side, HALF.shoulders, { x: 0, y: shoulder.y - 1 });
    paintArm(ctx, paints, top, at(side, HALF.hands, limb.elbow), at(side, HALF.hands, limb.hand), side < 0);
  };

  // The leg further from the camera first.
  for (const [limb, side] of [...sides].sort(([a], [b]) => Number(inFront(a.ankle)) - Number(inFront(b.ankle)))) {
    const ankle = at(side, HALF.hips, limb.ankle);
    paintLeg(ctx, paints, at(side, HALF.hips, hip), at(side, HALF.hips, limb.knee), ankle, side < 0);
    // The boot is a block under the ankle, a little deeper when the toes point at the camera.
    const { boots } = paints;
    ctx.fillStyle = side < 0 ? boots.dark : boots.base;
    plot(ctx, Math.round(ankle.x - 1.5), Math.round(ankle.y) - 2, 3, fromBehind ? 2 : 3);
  }
  for (const side of sides) if (!inFront(side[0].hand)) paintArmOn(side);
  paintTorso(ctx, paints, hip, shoulder, HALF.torsoWidth, fromBehind);
  paintHead(ctx, paints, { x: 0, y: skeleton.head.y }, false, fromBehind, true);
  for (const side of sides) if (inFront(side[0].hand)) paintArmOn(side);

  addOutline(ctx, COLOURS.outline);

  // The number goes on after the outline, which would otherwise run round it.
  if (fromBehind) {
    const middleY = PLAYER_SPRITE.anchorY - (hip.y + shoulder.y) / 2;
    ctx.fillStyle = paints.number;
    drawNumber(ctx, shirtNumber, PLAYER_SPRITE.anchorX - Math.floor(numberWidth(shirtNumber) / 2), Math.round(middleY - 3));
  }
  return canvas;
}

/** Thigh (the top of it in the shorts), then the sock with a band of trim at the top. */
function paintLeg(ctx: Context, paints: Paints, hip: Point, knee: Point, ankle: Point, far: boolean): void {
  const { skin, shorts, socks, trim } = paints;
  paintPart(ctx, hip, knee, BODY.thighWidth, (at, across) => {
    if (at <= BODY.shortsLeg) return far || across < -0.45 ? shorts.dark : shorts.base;
    return far || across < -0.45 ? skin.dark : skin.base;
  });
  paintPart(ctx, knee, ankle, BODY.shinWidth, (at, across) => {
    if (at < 1.5) return far ? skin.dark : skin.base;
    if (at < 2.5) return trim;
    return far || across < -0.4 ? socks.dark : socks.base;
  });
}

/** A boot seen from the side, from the ankle to the toe. */
function paintBoot(ctx: Context, paints: Paints, ankle: Point, toe: Point, far: boolean): void {
  const { boots } = paints;
  paintPart(ctx, ankle, toe, BODY.footHeight + 1, (at, across) => {
    if (far) return boots.dark;
    return at > BODY.foot - 1.5 && across > 0 ? boots.light : boots.base;
  });
}

/** Sleeve, bare forearm and hand; or for a goalkeeper, a long sleeve and a glove. */
function paintArm(ctx: Context, paints: Paints, shoulder: Point, elbow: Point, hand: Point, far: boolean): void {
  const { shirt, skin, trim } = paints;
  const longSleeves = paints.gloves;
  paintPart(ctx, shoulder, elbow, BODY.armWidth, (at, across) => {
    if (!longSleeves && at > BODY.sleeve + 1) return far ? skin.dark : skin.base;
    if (!longSleeves && at > BODY.sleeve) return far ? shirt.dark : trim;
    return far || across < -0.5 ? shirt.dark : shirt.base;
  });
  paintPart(ctx, elbow, hand, BODY.armWidth - 1, shaded(longSleeves ? shirt : skin, far));

  const size = paints.gloves ? BODY.glove : BODY.hand;
  ctx.fillStyle = paints.gloves ? (far ? COLOURS.gloveShade : COLOURS.glove) : far ? skin.dark : skin.base;
  plot(ctx, Math.round(hand.x - size / 2), Math.round(hand.y - size / 2), size, size);
}

/** Shorts round the hips, then the shirt up to the shoulders, with stripes, a collar and a highlight. */
function paintTorso(ctx: Context, paints: Paints, hip: Point, shoulder: Point, width: number, fromBehind: boolean): void {
  const { shirt, shorts, stripes, trim, skin } = paints;
  const length = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);

  paintPart(ctx, hip, shoulder, width, (at, across) => {
    // The bottom of the torso is the top of the shorts.
    if (at < 2.5) return across < -0.5 ? shorts.dark : shorts.base;
    if (at > length - 1 && !fromBehind && Math.abs(across) < 0.35) return skin.base;
    if (at > length - 1) return Math.abs(across) < 0.6 && !fromBehind ? trim : shirt.light;

    const striped = stripes !== null && (Math.abs(across - 0.5) < 0.2 || Math.abs(across + 0.35) < 0.2);
    const cloth = striped ? stripes : shirt;
    // Shadow down the trailing side and where the shirt hangs over the shorts.
    return across < -0.5 || at < 4 ? cloth.dark : cloth.base;
  });
}

/**
 * The head, its face or the back of it, and the hair. It is painted
 * upright, or lying on its side for a body that is nearly level, by
 * giving every block in "head" pixels: `forward` from -3 to 3 across the
 * head (towards the face, when seen from the side), `up` from the bottom of
 * it towards the crown.
 *
 * `endOn` is a head seen from straight behind or in front, which is the
 * same on both sides, where a head seen from the side has a front and a back.
 */
function paintHead(
  ctx: Context,
  paints: Paints,
  centre: Point,
  lyingDown: boolean,
  fromBehind: boolean,
  endOn: boolean,
): void {
  const { skin, hair, hairStyle } = paints;
  const halfWidth = (BODY.headWidth - 1) / 2;

  const block = (forward: number, up: number, width: number, height: number, colour: string) => {
    ctx.fillStyle = colour;
    if (lyingDown) {
      // Crown towards the front of the picture, face towards the grass.
      const x = Math.round(centre.x - BODY.headHeight / 2) + up;
      const y = Math.round(centre.y + halfWidth) - forward - width + 1;
      plot(ctx, x, y, height, width);
    } else {
      const x = Math.round(centre.x - halfWidth) + forward + 3;
      const y = Math.round(centre.y - BODY.headHeight / 2) + up;
      plot(ctx, x, y, width, height);
    }
  };

  // A rounded block of skin.
  block(-2, 0, 5, 8, skin.base);
  block(-3, 1, 7, 6, skin.base);

  // The face, from the top down: brows, eyes, nose, mouth. Hair is painted
  // afterwards, so a fringe can come down over the brows.
  if (!fromBehind && endOn) {
    // From in front: symmetrical, with the nose a shadow down the middle.
    block(-2, 5, 2, 1, skin.dark);
    block(1, 5, 2, 1, skin.dark);
    block(-2, 4, 1, 1, COLOURS.eye);
    block(2, 4, 1, 1, COLOURS.eye);
    block(0, 3, 1, 1, skin.dark);
    block(-1, 1, 3, 1, skin.dark);
    block(-3, 3, 1, 2, skin.dark);
    block(3, 3, 1, 2, skin.dark);
  } else if (!fromBehind) {
    // From the side, turned a little towards the camera: both eyes towards
    // the front of the head, the nose sticking out past it, an ear behind.
    block(0, 5, 3, 1, skin.dark);
    block(0, 4, 1, 1, COLOURS.eye);
    block(2, 4, 1, 1, COLOURS.eye);
    block(4, 3, 1, 1, skin.base);
    block(3, 2, 1, 1, skin.dark);
    block(1, 1, 2, 1, skin.dark);
    block(-2, 3, 1, 2, skin.dark);
  }

  /** Close-cropped hair: the base of most styles. From behind it covers the whole head. */
  const cap = () => {
    block(-2, 7, 5, 1, hair.base);
    block(-3, 6, 7, 1, hair.base);
    if (fromBehind) {
      block(-3, 2, 7, 4, hair.base);
      block(-3, 2, 7, 1, hair.dark);
    } else if (endOn) {
      // A little at each temple, above the ears.
      block(-3, 5, 1, 1, hair.base);
      block(3, 5, 1, 1, hair.base);
    } else {
      // Down the back of the head, behind the ear.
      block(-3, 3, 1, 3, hair.base);
      block(-2, 5, 1, 1, hair.base);
    }
    block(0, 7, 2, 1, hair.light);
  };

  switch (hairStyle) {
    case 'short':
      cap();
      break;
    case 'bald':
      block(0, 7, 2, 1, skin.light);
      break;
    case 'afro':
      cap();
      block(-3, 8, 7, 2, hair.base);
      block(-4, 5, 9, 3, hair.base);
      if (fromBehind) {
        block(-4, 3, 9, 2, hair.base);
      } else if (endOn) {
        // Outside the ears, so the eyes stay clear of it.
        block(-4, 3, 1, 2, hair.base);
        block(4, 3, 1, 2, hair.base);
      } else {
        block(-4, 3, 2, 2, hair.base);
      }
      block(0, 9, 3, 1, hair.light);
      break;
    case 'long':
      cap();
      // Down past the collar: across the back, or behind each ear from in front.
      if (fromBehind) {
        block(-3, -2, 7, 4, hair.base);
      } else if (endOn) {
        block(-4, -2, 1, 8, hair.base);
        block(4, -2, 1, 8, hair.base);
      } else {
        block(-4, -2, 2, 8, hair.base);
      }
      break;
    case 'mohawk':
      // Shaved sides with a strip standing up along the middle.
      if (fromBehind) block(-1, 2, 3, 8, hair.base);
      else if (endOn) block(-1, 6, 3, 4, hair.base);
      else block(-2, 7, 5, 3, hair.base);
      block(0, 9, 1, 1, hair.light);
      break;
  }
}
