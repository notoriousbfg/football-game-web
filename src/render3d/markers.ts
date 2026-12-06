import {
  CanvasTexture,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';
import { HALF_LENGTH, HALF_WIDTH } from '../config';
import { attackDirection, type World } from '../sim/types';
import type { Figure } from './figure';
import { place } from './space';

/**
 * The signs drawn into the scene that aren't really there: the ring under
 * the player you control and the pointer over their head, the ring under
 * whoever a pass would go to, the arrow showing where a kick will go, the
 * stars over star players, and the lines of an offside replay.
 */

/**
 * Outline of the aim arrow in metres, as [ahead of the player, to their left]:
 * tip, one wing, the notch at the back, the other wing.
 */
const AIM_ARROW = [
  [4.6, 0],
  [2.9, 1.1],
  [3.3, 0],
  [2.9, -1.1],
] as const;

const COLOURS = {
  /** Brighter than plain yellow, so it catches a little glow. */
  you: new Color(1.25, 1.0, 0.2),
  passTarget: '#ffffff',
  aim: '#eef5d8',
  star: '#f6d54a',
  offsideShade: '#060a14',
  offsideLine: '#4a7de0',
  offsideAttacker: '#e0483c',
} as const;

/** How far above the grass flat markers lie, so they never flicker against it. */
const LIFT = 0.03;
const POINTER_ABOVE_HEAD = 0.45;
const STAR_ABOVE_HEAD = 0.4;
const OFFSIDE_LINE_WIDTH = 0.25;

export class Markers {
  readonly group = new Group();
  private readonly ring = flat(new RingGeometry(0.72, 0.95, 48), COLOURS.you, 0.95);
  private readonly passRing = flat(new RingGeometry(0.75, 0.9, 48), COLOURS.passTarget, 0.5);
  private readonly pointer = new Mesh(new ConeGeometry(0.2, 0.34, 4), new MeshBasicMaterial({ color: COLOURS.you }));
  private readonly arrow = flat(arrowShape(), COLOURS.aim, 0.4);
  private readonly stars = new Map<Figure, Sprite>();
  private readonly shade = flat(new PlaneGeometry(1, 1), COLOURS.offsideShade, 0.4);
  private readonly defenderLine = flat(new PlaneGeometry(1, 1), COLOURS.offsideLine, 1);
  private readonly attackerLine = flat(new PlaneGeometry(1, 1), COLOURS.offsideAttacker, 1);

  constructor(
    private readonly world: World,
    private readonly figures: Figure[],
  ) {
    // The cone is made point-up: turn it over to point down at the player.
    this.pointer.rotation.x = Math.PI;
    this.group.add(this.ring, this.passRing, this.pointer, this.arrow, this.shade, this.defenderLine, this.attackerLine);

    const star = new SpriteMaterial({ map: starTexture(), depthTest: false, transparent: true });
    for (const figure of figures) {
      const sprite = new Sprite(star);
      sprite.scale.setScalar(0.55);
      this.stars.set(figure, sprite);
      this.group.add(sprite);
    }
  }

  update(seconds: number): void {
    const { world } = this;
    // None of it belongs in a goal replay.
    this.group.visible = world.phase !== 'replay';
    if (!this.group.visible) return;

    const you = world.controlled;
    const yourFigure = this.figures[world.players.indexOf(you)];
    place(this.ring, you.pos.x, you.pos.y, LIFT);
    // The pointer bobs gently, so it catches the eye.
    place(this.pointer, you.pos.x, you.pos.y, yourFigure.headHeight + POINTER_ABOVE_HEAD + 0.06 * Math.sin(seconds * 5));
    this.pointer.rotation.y = seconds * 2;

    const target = world.passTarget;
    this.passRing.visible = target !== null;
    if (target) place(this.passRing, target.pos.x, target.pos.y, LIFT);

    this.arrow.visible = world.ball.owner === you;
    place(this.arrow, you.pos.x, you.pos.y, LIFT);
    this.arrow.rotation.z = you.facing;

    this.figures.forEach((figure, i) => {
      const player = world.players[i];
      const sprite = this.stars.get(figure)!;
      // Substitutions can change who is a star; the one you control has the pointer instead.
      sprite.visible = player.star && player !== you;
      place(sprite, player.pos.x, player.pos.y, figure.headHeight + STAR_ABOVE_HEAD);
    });

    this.showOffside();
  }

  /**
   * The offside replay, drawn the way television does: everything beyond
   * the offside line is darkened, with one line across the pitch for the
   * defenders and another through the attacker who was beyond it.
   */
  private showOffside(): void {
    const { review } = this.world;
    this.shade.visible = this.defenderLine.visible = review !== null;
    this.attackerLine.visible = review?.offender != null;
    if (!review) return;

    const goalLine = attackDirection(review.team) * HALF_LENGTH;
    stretchAcross(this.shade, (review.lineX + goalLine) / 2, Math.abs(goalLine - review.lineX), LIFT);
    stretchAcross(this.defenderLine, review.lineX, OFFSIDE_LINE_WIDTH, LIFT * 2);
    if (review.offender) stretchAcross(this.attackerLine, review.offender.pos.x, OFFSIDE_LINE_WIDTH, LIFT * 2);
  }
}

/** A flat shape lying on the grass, in one see-through colour. */
function flat(geometry: PlaneGeometry | RingGeometry | ShapeGeometry, colour: string | Color, opacity: number): Mesh {
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, side: DoubleSide }),
  );
  // Shapes are made upright, facing you. Laid on their backs, their "up" points across the pitch.
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** Makes a flat band from touchline to touchline, `length` metres along the pitch and centred at `x`. */
function stretchAcross(mesh: Mesh, x: number, length: number, lift: number): void {
  place(mesh, x, 0, lift);
  mesh.scale.set(length, HALF_WIDTH * 2, 1);
}

function arrowShape(): ShapeGeometry {
  const shape = new Shape();
  AIM_ARROW.forEach(([ahead, across], i) => (i === 0 ? shape.moveTo(ahead, across) : shape.lineTo(ahead, across)));
  return new ShapeGeometry(shape);
}

function starTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = COLOURS.star;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 28 : 12;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(32 + Math.cos(angle) * radius, 32 + Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  return new CanvasTexture(canvas);
}
