import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, wrapAngle } from '../core/math';
import { BOOT_COLOURS, HAIR_COLOURS, SKIN_TONES, type Kit } from '../render/palette';
import type { SquadPlayer } from '../sim/attributes';
import { isOnTheFloor, jumpLiftOf } from '../sim/player';
import { showTurnOf } from '../sim/skill';
import type { Player, World } from '../sim/types';
import { HEAD_RADIUS, headPieces } from './head';
import { getUp, poseFor, STANDING, type Motion, type Pose } from './pose';
import { paint } from './shapes';
import { place } from './space';
import { runningStyleOf, type RunningStyle } from './style';

/**
 * A player's body: a jointed figure, like an artist's wooden mannequin.
 *
 * It is made of rigid pieces (thigh, shin, foot, forearm and so on) hung
 * from one another at the joints, so turning the hip swings the whole leg
 * and bending the knee swings just the shin and foot. Nothing bends or
 * stretches: all of the movement is joints turning.
 *
 * Which way each joint is turned at any moment is a "pose" (see pose.ts).
 * Each frame the figure asks what pose the player should be in, and eases
 * its joints towards it, which is what blends one movement into the next.
 *
 * The figure also keeps track of how the player is moving (speeding up,
 * turning, just got up off the grass), which the pose uses to lean them
 * into what they are doing.
 */

/** Body measurements, in metres. The figure stands about 1.8 m tall. */
const BODY = {
  ankle: 0.07,
  shin: 0.44,
  thigh: 0.44,
  /** Half the distance between the hip joints, and between the shoulders. */
  hipApart: 0.095,
  shoulderApart: 0.188,
  /** From the hips up to the shoulders, and on up to the middle of the head. */
  torso: 0.5,
  neck: 0.19,
  upperArm: 0.29,
  forearm: 0.26,
  head: HEAD_RADIUS,
} as const;

/** How high the hips are when standing straight. */
export const HIP_HEIGHT = BODY.ankle + BODY.shin + BODY.thigh;

/**
 * Players are drawn a little larger than life, so they read clearly from
 * the main camera high in the stand.
 */
const FIGURE_SCALE = 1.12;

/** How the figure reacts to the way its player is moving. */
const MOTION = {
  /** How quickly its sense of "turning" and "speeding up" settles: higher follows more closely but is twitchier. */
  smoothing: 7,
  /** Seconds it takes to get back up after a slide or a dive. */
  getUpTime: 0.55,
} as const;

/** One material is shared by every piece that is coloured point by point. */
const PAINTED = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });

type Side = 'L' | 'R';
const SIDES = ['L', 'R'] as const;

export class Figure {
  /** Stands on the grass where the player is, turned the way they face. */
  readonly root = new Group();
  /** The hips. Tipping this tips the whole body: forwards, backwards, or over onto its side. */
  private readonly body = new Group();
  private readonly torso = new Group();
  private readonly head = new Group();
  private readonly shoulder: Record<Side, Group> = { L: new Group(), R: new Group() };
  private readonly elbow: Record<Side, Group> = { L: new Group(), R: new Group() };
  private readonly hip: Record<Side, Group> = { L: new Group(), R: new Group() };
  private readonly knee: Record<Side, Group> = { L: new Group(), R: new Group() };
  private readonly ankle: Record<Side, Group> = { L: new Group(), R: new Group() };

  /** The pose the joints are in right now, and the one they are moving towards. */
  private readonly pose: Pose = { ...STANDING };
  private readonly target: Pose = { ...STANDING };
  private readonly motion: Motion = { turning: 0, speedingUp: 0 };
  /** How this player carries themselves when they run. */
  private style: RunningStyle;
  private lastFacing = 0;
  private lastSpeed = 0;
  /** Seconds since they were last down on the grass. */
  private sinceDown = Infinity;

  /** Whose body this was built as: after a substitution it is rebuilt. */
  private builtFor: SquadPlayer | null = null;
  private readonly made: { geometry: BufferGeometry[]; material: MeshStandardMaterial[] } = {
    geometry: [],
    material: [],
  };

  constructor(
    private readonly player: Player,
    private readonly kit: Kit,
  ) {
    this.root.scale.setScalar(FIGURE_SCALE);
    this.root.add(this.body);
    this.body.add(this.torso, this.hip.L, this.hip.R);
    this.torso.add(this.head, this.shoulder.L, this.shoulder.R);
    this.head.position.y = BODY.torso + BODY.neck;

    for (const side of SIDES) {
      // The player's left is the far side of the body when they face along +x.
      const across = side === 'L' ? -1 : 1;
      this.shoulder[side].position.set(0, BODY.torso - 0.045, across * BODY.shoulderApart);
      this.shoulder[side].add(this.elbow[side]);
      this.elbow[side].position.y = -BODY.upperArm;
      this.hip[side].position.z = across * BODY.hipApart;
      this.hip[side].add(this.knee[side]);
      this.knee[side].position.y = -BODY.thigh;
      this.knee[side].add(this.ankle[side]);
      this.ankle[side].position.y = -BODY.shin;
    }
    this.lastFacing = player.facing;
    this.style = runningStyleOf(player.profile);
  }

  /** How high above the grass this player's head is right now, in metres. */
  get headHeight(): number {
    return (HIP_HEIGHT + BODY.torso + BODY.neck + BODY.head * 2) * FIGURE_SCALE + jumpLiftOf(this.player);
  }

  /** Moves the figure to where the player is and into the pose they should be in. */
  update(world: World, frameTime: number): void {
    const { player } = this;
    if (this.builtFor !== player.profile) this.build();

    place(this.root, player.pos.x, player.pos.y, jumpLiftOf(player));
    // A spin or a step-over is drawn turned away from where they are really heading.
    this.root.rotation.y = player.facing + showTurnOf(player);

    this.feelMotion(frameTime);
    let quickness = poseFor(player, world, this.motion, this.style, this.target);
    // Just been down on the grass: climb back up through a crouch rather than springing upright.
    if (this.sinceDown > 0 && this.sinceDown < MOTION.getUpTime) {
      quickness = getUp(this.target, this.sinceDown / MOTION.getUpTime);
    }

    const pose = this.pose;
    for (const joint of Object.keys(pose) as (keyof Pose)[]) {
      pose[joint] = damp(pose[joint], this.target[joint], quickness, frameTime);
    }
    this.applyPose();
  }

  /** Works out how the player has been moving since the last frame. */
  private feelMotion(frameTime: number): void {
    const { player, motion } = this;
    const speed = Math.hypot(player.vel.x, player.vel.y);
    if (isOnTheFloor(player)) this.sinceDown = 0;
    else this.sinceDown += frameTime;

    // Nothing to measure while the game is paused (no time has passed).
    if (frameTime > 0 && frameTime < 1) {
      const turning = clamp(wrapAngle(player.facing - this.lastFacing) / frameTime, -8, 8);
      const speedingUp = clamp((speed - this.lastSpeed) / frameTime, -20, 20);
      motion.turning = damp(motion.turning, turning, MOTION.smoothing, frameTime);
      motion.speedingUp = damp(motion.speedingUp, speedingUp, MOTION.smoothing, frameTime);
    }
    this.lastFacing = player.facing;
    this.lastSpeed = speed;
  }

  /** Turns every joint to match the current pose. */
  private applyPose(): void {
    const { pose, body } = this;
    body.position.y = HIP_HEIGHT + pose.height;
    // Turning about the sideways axis tips forwards and back; about the forwards axis tips onto a side.
    body.rotation.set(pose.roll, 0, -pose.pitch);
    this.torso.rotation.set(0, pose.twist, -pose.lean);
    this.head.rotation.set(0, pose.headTurn, -pose.nod);

    this.shoulder.L.rotation.set(pose.armOutL, 0, pose.shoulderL);
    this.shoulder.R.rotation.set(-pose.armOutR, 0, pose.shoulderR);
    this.elbow.L.rotation.z = pose.elbowL;
    this.elbow.R.rotation.z = pose.elbowR;
    this.hip.L.rotation.set(pose.legOutL, 0, pose.hipL);
    this.hip.R.rotation.set(-pose.legOutR, 0, pose.hipR);
    this.knee.L.rotation.z = -pose.kneeL;
    this.knee.R.rotation.z = -pose.kneeR;
    this.ankle.L.rotation.z = -pose.ankleL;
    this.ankle.R.rotation.z = -pose.ankleR;
  }

  /** Makes the pieces of the body in this player's colours and hangs them on the joints. */
  private build(): void {
    const { player, kit } = this;
    this.dispose();
    this.builtFor = player.profile;
    this.style = runningStyleOf(player.profile);

    const skin = SKIN_TONES[player.look.skin] ?? SKIN_TONES.tan;
    const hair = HAIR_COLOURS[player.look.hair] ?? HAIR_COLOURS.black;
    const boots = BOOT_COLOURS[player.look.boots] ?? BOOT_COLOURS.black;
    const keeper = player.role === 'keeper';

    // Shorts: round the hips and under between the legs.
    this.attach(this.body, [
      paint(turned([[0.0, -0.17], [0.07, -0.16], [0.13, -0.11], [0.156, -0.02], [0.148, 0.09], [0.02, 0.1]], 0.8, 1.14), kit.shorts),
    ]);

    // The chest is wider than it is deep, narrowest at the waist, and closes in to the neck.
    const shirt = new MeshStandardMaterial({ map: shirtTexture(kit, player.number), roughness: 0.72 });
    this.made.material.push(shirt);
    const chest = turned(
      [[0.13, 0.04], [0.124, 0.14], [0.142, 0.28], [0.152, 0.38], [0.146, 0.45], [0.105, 0.505], [0.055, 0.53], [0.0, 0.535]],
      0.7,
      1.32,
    );
    this.made.geometry.push(chest);
    this.torso.add(shadowed(new Mesh(chest, shirt)));
    this.attach(this.torso, [
      // A collar, and the neck rising out of it.
      paint(new CylinderGeometry(0.062, 0.07, 0.025, 14), kit.trim, 0, BODY.torso + 0.03, 0),
      paint(new CylinderGeometry(0.046, 0.054, 0.12, 12), skin, 0, BODY.torso + 0.08, 0),
    ]);

    // Shadows are too coarse for something as small as a face: the head is lit evenly instead.
    this.attach(this.head, headPieces(skin, hair, player.look.hairStyle, player.name)).receiveShadow = false;

    for (const side of SIDES) {
      const sleeve = keeper ? BODY.upperArm : BODY.upperArm * 0.62;
      this.attach(this.shoulder[side], [
        // The round of the shoulder, the sleeve with its cuff, and the bare arm below it.
        paint(new SphereGeometry(0.06, 12, 10), kit.shirt),
        tapered(0.058, 0.052, sleeve, kit.shirt),
        paint(new CylinderGeometry(0.054, 0.054, 0.02, 12), kit.trim, 0, -sleeve, 0),
        tapered(0.046, 0.04, BODY.upperArm - sleeve + 0.001, skin, -sleeve),
      ]);
      this.attach(this.elbow[side], [
        paint(new SphereGeometry(0.041, 10, 8), keeper ? kit.shirt : skin),
        tapered(0.041, 0.031, BODY.forearm, keeper ? kit.shirt : skin),
        // A hand, flat like a mitten, or a keeper's glove.
        keeper
          ? paint(new SphereGeometry(0.07, 12, 10).scale(0.75, 1.15, 1), '#eceae0', 0, -BODY.forearm - 0.05, 0)
          : paint(new SphereGeometry(0.045, 10, 8).scale(0.55, 1.25, 0.9), skin, 0, -BODY.forearm - 0.04, 0),
      ]);
      this.attach(this.hip[side], [
        // The thigh narrows to the knee; the leg of the shorts covers the top of it.
        paint(turned([[0.0, 0.03], [0.08, 0.0], [0.078, -0.16], [0.062, -0.36], [0.052, -0.44]]), skin),
        paint(turned([[0.0, 0.04], [0.09, 0.02], [0.096, -0.1], [0.1, -0.23], [0.085, -0.235]]), kit.shorts),
      ]);
      this.attach(this.knee[side], [
        paint(new SphereGeometry(0.054, 10, 8), skin),
        // The sock, with the swell of the calf behind the shin, and a band at the top.
        paint(turned([[0.052, -0.07], [0.062, -0.16], [0.056, -0.27], [0.042, -0.4], [0.04, -0.46]]), kit.socks, -0.008, 0, 0),
        paint(new CylinderGeometry(0.056, 0.056, 0.045, 12), kit.trim, -0.004, -0.085, 0),
      ]);
      this.attach(this.ankle[side], [
        // The boot: a rounded upper running forwards from the heel, on a dark sole.
        paint(new CapsuleGeometry(0.046, 0.15, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 1), boots, 0.055, -0.02, 0),
        paint(new SphereGeometry(0.048, 10, 8), boots, -0.015, 0.0, 0),
        paint(new BoxGeometry(0.22, 0.012, 0.075), '#2c2d33', 0.055, -0.056, 0),
      ]);
    }
  }

  /** Joins some painted shapes into one piece and hangs it on a joint. */
  private attach(joint: Group, shapes: BufferGeometry[]): Mesh {
    const geometry = mergeGeometries(shapes);
    for (const shape of shapes) shape.dispose();
    this.made.geometry.push(geometry);
    const mesh = shadowed(new Mesh(geometry, PAINTED));
    joint.add(mesh);
    return mesh;
  }

  /** Throws away the pieces made for the last player to wear this body. */
  private dispose(): void {
    const joints = [this.body, this.torso, this.head];
    for (const side of SIDES) {
      joints.push(this.shoulder[side], this.elbow[side], this.hip[side], this.knee[side], this.ankle[side]);
    }
    for (const joint of joints) {
      for (const child of [...joint.children]) if (child instanceof Mesh) joint.remove(child);
    }
    for (const geometry of this.made.geometry) geometry.dispose();
    for (const material of this.made.material) {
      material.map?.dispose();
      material.dispose();
    }
    this.made.geometry.length = 0;
    this.made.material.length = 0;
  }
}

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A shape made the way a potter or a wood-turner makes one: an outline,
 * given as [distance out from the middle, height] points, spun round the
 * upright axis. `deep` and `wide` then squash it front to back and stretch
 * it side to side, since bodies aren't round.
 */
function turned(outline: [number, number][], deep = 1, wide = 1): BufferGeometry {
  const points = outline.map(([radius, height]) => new Vector2(Math.max(radius, 0.0001), height));
  // The outline must run upwards for the surface to face outwards.
  if (points[0].y > points[points.length - 1].y) points.reverse();
  // Spun shapes begin and end at the player's right side. Turn that seam to the back, where a shirt's picture wants it.
  return new LatheGeometry(points, 20).rotateY(-Math.PI / 2).scale(deep, 1, wide);
}

/** A rod hanging down from a joint that narrows towards its far end: an upper arm or forearm. */
function tapered(top: number, bottom: number, length: number, colour: string, from = 0): BufferGeometry {
  return paint(new CylinderGeometry(top, bottom, length, 12), colour, 0, from - length / 2, 0);
}

/**
 * The picture wrapped round the chest: the shirt's colour and stripes, a
 * line of trim down each side, and the number on the back and (smaller) on
 * the front. The picture's left and right edges meet down the middle of the
 * player's back, so the middle of the picture is the middle of their chest.
 */
function shirtTexture(kit: Kit, number: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = kit.shirt;
  ctx.fillRect(0, 0, 512, 256);
  if (kit.stripes) {
    ctx.fillStyle = kit.stripes;
    const stripes = 8;
    for (let i = 0; i < stripes; i++) ctx.fillRect((i + 0.25) * (512 / stripes), 0, 512 / stripes / 2, 256);
  }
  // A thin line of trim down each side seam, a quarter and three quarters of the way across.
  ctx.fillStyle = kit.trim;
  ctx.fillRect(125, 60, 6, 196);
  ctx.fillRect(381, 60, 6, 196);

  // Behind the back number on a striped shirt goes a plain patch, so it can be read.
  if (kit.stripes) {
    ctx.fillStyle = kit.shirt;
    ctx.fillRect(0, 70, 62, 100);
    ctx.fillRect(450, 70, 62, 100);
  }
  ctx.fillStyle = kit.number;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 92px system-ui, sans-serif';
  // The big one on the back is drawn in two halves, one at each edge of the picture.
  ctx.fillText(String(number), 0, 122);
  ctx.fillText(String(number), 512, 122);
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(String(number), 256, 150);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
