import { showTurnOf } from '../sim/skill';
import { HALF_LENGTH, HALF_WIDTH, HEADER, PLAYER, VIEW } from '../config';
import { chargePower } from '../sim/actions';
import { isDivingHigh, jumpLiftOf, STANDING_SPEED } from '../sim/player';
import type { SquadPlayer } from '../sim/attributes';
import {
  attackDirection,
  type OffsideReview,
  type Player,
  type TeamId,
  type World,
} from '../sim/types';
import { Camera } from './camera';
import { Crowd } from './crowd';
import { drawGoalHalf, GOAL_FAR_DEPTH, GOAL_NEAR_DEPTH } from './goal';
import { COLOURS, matchKits, type ClubKits } from './palette';
import { drawMinimap } from './minimap';
import { NetRipple } from './netRipple';
import type { Context } from './pixels';
import {
  createBallSprite,
  createPlayerSprites,
  createRingSprite,
  createShadowSprite,
  createStarSprite,
  facingFor,
  FRAME,
  headOffset,
  PLAYER_SPRITE,
  RUN_FRAMES,
  type PlayerSprites,
  type Sprite,
} from './sprites';
import { ShotView } from './shotView';
import { Stadium } from './stadium';

/** Something that stands up from the pitch and must be drawn in depth order. */
interface Drawable {
  /** Distance across the pitch from the camera. Larger is drawn first. */
  depth: number;
  updateDepth(): void;
  draw(): void;
}

/**
 * Outline of the aim arrow in metres, as [ahead of the player, to their left]:
 * tip, one wing, the notch at the back, the other wing.
 */
const AIM_ARROW = [
  [4.4, 0],
  [2.6, 1.15],
  [3.1, 0],
  [2.6, -1.15],
] as const;

/** Metres above the pitch at which a star player's marker floats. */
const STAR_HEIGHT = 2.3;
/** Thickness of the lines on the offside replay, in canvas pixels. */
const OFFSIDE_LINE_WIDTH = 3;
const ENERGY_BAR = { width: 28, height: 3, belowFeet: 10 } as const;
const CHARGE_BAR = { width: 28, height: 5, aboveHead: 2.3 } as const;

/**
 * Draws the world. The renderer only reads the simulation, never changes it,
 * so the look of the game can change without touching the rules.
 */
export class Renderer {
  private readonly ctx: Context;
  private readonly camera = new Camera();
  private readonly stadium: Stadium;
  private readonly crowd: Crowd;
  private readonly ballSprite = createBallSprite();
  private readonly playerShadow = createShadowSprite(18, 7);
  private readonly star = createStarSprite();
  private readonly ballShadow = createShadowSprite(7, 4);
  private readonly marker = createRingSprite(30, 13, COLOURS.marker);
  private readonly passTarget = createRingSprite(32, 14, COLOURS.passTarget);
  /** Each player's pictures, and whose look they were painted from. */
  private readonly netRipple = new NetRipple();
  private readonly playerSprites = new Map<Player, { of: SquadPlayer; sprites: PlayerSprites }>();
  private readonly drawables: Drawable[] = [];
  /** What each team is wearing today. */
  private readonly kits: Record<TeamId, ClubKits>;
  /** The goal replay is drawn by a view of its own, from behind the shot. */
  private readonly shotView: ShotView;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: World,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    this.kits = matchKits(world.teams.home.club, world.teams.away.club);
    // The same supporters are in their seats in both views.
    this.crowd = new Crowd(this.kits.home.outfield);
    const { crowd } = this;
    this.stadium = new Stadium(crowd);
    this.shotView = new ShotView(ctx, this.ballSprite, this.netRipple, crowd, (player, away, right) =>
      this.spriteOf(player, away, right, false),
    );

    for (const player of world.players) {
      this.drawables.push({
        depth: 0,
        updateDepth() {
          this.depth = player.pos.y;
        },
        draw: () => this.drawPlayer(player),
      });
    }

    const { ball } = world;
    this.drawables.push({
      depth: 0,
      updateDepth() {
        this.depth = ball.pos.y;
      },
      draw: () => this.drawBall(),
    });

    for (const end of [-1, 1] as const) {
      this.drawables.push(
        { depth: GOAL_FAR_DEPTH, updateDepth() {}, draw: () => drawGoalHalf(this.ctx, this.camera, end, 'far', this.netRipple) },
        { depth: GOAL_NEAR_DEPTH, updateDepth() {}, draw: () => drawGoalHalf(this.ctx, this.camera, end, 'near', this.netRipple) },
      );
    }

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.camera.follow(world.ball, Infinity);
  }

  render(frameTime: number): void {
    const { ctx, canvas, world, camera } = this;
    this.netRipple.update(world);
    this.crowd.update(world);

    if (world.phase === 'replay') {
      this.shotView.draw(world);
      return;
    }

    // During an offside replay the picture is of the offender, not the ball.
    camera.follow(world.review?.offender ?? world.ball, frameTime);

    ctx.fillStyle = COLOURS.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.stadium.draw(ctx, camera);
    if (world.review) this.drawOffsideLines(world.review);

    // Flat things on the grass first: shadows and rings.
    for (const player of world.players) {
      this.drawFlat(this.playerShadow, player.pos.x, player.pos.y);
    }
    this.drawFlat(this.ballShadow, world.ball.pos.x, world.ball.pos.y);
    this.drawFlat(this.marker, world.controlled.pos.x, world.controlled.pos.y);
    if (world.passTarget) {
      this.drawFlat(this.passTarget, world.passTarget.pos.x, world.passTarget.pos.y);
    }
    if (world.ball.owner === world.controlled) this.drawAimArrow(world.controlled);

    // Then everything upright, furthest away first, so nearer things overlap.
    for (const drawable of this.drawables) drawable.updateDepth();
    this.drawables.sort((a, b) => b.depth - a.depth);
    for (const drawable of this.drawables) drawable.draw();

    this.drawEnergyBar();
    this.drawChargeBar();
    drawMinimap(ctx, world);
  }

  /**
   * The canvas is about VIEW.targetHeight pixels tall and stretched by a
   * whole number to fill the window, so pixels stay square and sharp. On a
   * 1080p screen that is one canvas pixel per screen pixel; on a 4K screen
   * each is doubled, which keeps the amount of drawing per frame the same.
   */
  private resize(): void {
    const { canvas } = this;
    const pixelSize = Math.max(1, Math.round(window.innerHeight / VIEW.targetHeight));
    canvas.width = Math.ceil(window.innerWidth / pixelSize);
    canvas.height = Math.ceil(window.innerHeight / pixelSize);
    canvas.style.width = `${canvas.width * pixelSize}px`;
    canvas.style.height = `${canvas.height * pixelSize}px`;

    // Resizing a canvas resets its settings. Keep resized sprites hard-edged.
    this.ctx.imageSmoothingEnabled = false;
    this.camera.setViewport(canvas.width, canvas.height);
    this.shotView.setViewport(canvas.width, canvas.height);
  }

  /**
   * Draws a sprite at a pitch position, sized for its distance from the
   * camera. The anchor is the point within the sprite (in its own pixels)
   * that sits exactly on that position.
   */
  private drawSprite(sprite: Sprite, x: number, y: number, z: number, anchorX: number, anchorY: number): void {
    const scale = this.camera.scaleAt(y, z);
    this.ctx.drawImage(
      sprite,
      Math.round(this.camera.screenX(x, y, z) - anchorX * scale),
      Math.round(this.camera.screenY(x, y, z) - anchorY * scale),
      Math.round(sprite.width * scale),
      Math.round(sprite.height * scale),
    );
  }

  /** Draws a sprite lying on the grass, centred on a pitch position. */
  private drawFlat(sprite: Sprite, x: number, y: number): void {
    this.drawSprite(sprite, x, y, 0, sprite.width / 2, sprite.height / 2);
  }

  /** A player's pictures, painted the first time they are needed and again after a substitution. */
  private spritesFor(player: Player): PlayerSprites {
    let entry = this.playerSprites.get(player);
    if (entry?.of !== player.profile) {
      const kits = this.kits[player.team];
      const kit = player.role === 'keeper' ? kits.keeper : kits.outfield;
      entry = { of: player.profile, sprites: createPlayerSprites(kit, player.look, player.number, player.role === 'keeper') };
      this.playerSprites.set(player, entry);
    }
    return entry.sprites;
  }

  /** The picture for a player as they are now, given which way they face as the camera sees it (see facingFor). */
  private spriteOf(player: Player, away: number, right: number, windingUp: boolean): Sprite {
    const frame = animationFrame(player, windingUp);
    return this.spritesFor(player)[facingFor(away, right, frame)][frame];
  }

  private drawPlayer(player: Player): void {
    // The player you control draws their leg back while you hold a kick button.
    const windingUp = player === this.world.controlled && this.world.charge.kind !== null;
    // The camera looks across the pitch, so "away" is towards the far touchline and "right" is up the pitch.
    const frame = animationFrame(player, windingUp);
    // A spin or a step-over is drawn turned away from where they are really heading.
    const shown = player.facing + showTurnOf(player);
    const facing = facingFor(Math.sin(shown), Math.cos(shown), frame);
    const sprite = this.spritesFor(player)[facing][frame];
    const lift = jumpLiftOf(player);
    this.drawSprite(sprite, player.pos.x, player.pos.y, lift, PLAYER_SPRITE.anchorX, PLAYER_SPRITE.anchorY);
    if (player.star) {
      // Over their head, wherever the pose has put it, and up with them when they jump.
      const { star } = this;
      const anchorX = star.width / 2 - headOffset(facing, frame);
      this.drawSprite(star, player.pos.x, player.pos.y, STAR_HEIGHT + lift, anchorX, star.height);
    }
  }

  private drawBall(): void {
    const { pos } = this.world.ball;
    this.drawSprite(this.ballSprite, pos.x, pos.y, pos.z, 3.5, 6);
  }

  /**
   * A see-through arrowhead on the grass in front of the player with the
   * ball, showing which way they are facing and so where a kick will go.
   * Its corners are pitch positions, so it lies flat in perspective.
   */
  private drawAimArrow(player: Player): void {
    const { ctx, camera } = this;
    const forwardX = Math.cos(player.facing);
    const forwardY = Math.sin(player.facing);

    ctx.fillStyle = COLOURS.aimArrow;
    ctx.beginPath();
    for (const [ahead, across] of AIM_ARROW) {
      // `ahead` runs along the facing direction, `across` at right angles to it.
      const x = player.pos.x + forwardX * ahead - forwardY * across;
      const y = player.pos.y + forwardY * ahead + forwardX * across;
      ctx.lineTo(camera.screenX(x, y), camera.screenY(x, y));
    }
    ctx.closePath();
    ctx.fill();
  }

  /**
   * The offside replay, drawn the way television does: everything beyond the
   * offside line is darkened, with one line across the pitch for the
   * defenders and another through the attacker who was beyond it.
   */
  private drawOffsideLines(review: OffsideReview): void {
    const { ctx } = this;
    const goalLineX = attackDirection(review.team) * HALF_LENGTH;

    ctx.fillStyle = COLOURS.offsideShade;
    ctx.beginPath();
    this.groundPoint(review.lineX, -HALF_WIDTH);
    this.groundPoint(review.lineX, HALF_WIDTH);
    this.groundPoint(goalLineX, HALF_WIDTH);
    this.groundPoint(goalLineX, -HALF_WIDTH);
    ctx.closePath();
    ctx.fill();

    this.drawLineAcrossPitch(review.lineX, COLOURS.offsideLine);
    if (review.offender) this.drawLineAcrossPitch(review.offender.pos.x, COLOURS.offsideAttacker);
  }

  /** A line from touchline to touchline at one distance up the pitch. */
  private drawLineAcrossPitch(x: number, colour: string): void {
    const { ctx } = this;
    ctx.strokeStyle = colour;
    ctx.lineWidth = OFFSIDE_LINE_WIDTH;
    ctx.beginPath();
    this.groundPoint(x, -HALF_WIDTH);
    this.groundPoint(x, HALF_WIDTH);
    ctx.stroke();
  }

  /** Adds a point on the grass to the shape being drawn. */
  private groundPoint(x: number, y: number): void {
    this.ctx.lineTo(this.camera.screenX(x, y), this.camera.screenY(x, y));
  }

  /** Sprint energy, shown under the player you control whenever it isn't full. */
  private drawEnergyBar(): void {
    const { ctx, camera } = this;
    const player = this.world.controlled;
    if (player.energy >= 1) return;

    const left = Math.round(camera.screenX(player.pos.x, player.pos.y) - ENERGY_BAR.width / 2);
    const top = Math.round(camera.screenY(player.pos.x, player.pos.y)) + ENERGY_BAR.belowFeet;

    ctx.fillStyle = COLOURS.chargeBack;
    ctx.fillRect(left - 1, top - 1, ENERGY_BAR.width + 2, ENERGY_BAR.height + 2);
    ctx.fillStyle = player.exhausted ? COLOURS.energyEmpty : COLOURS.energy;
    ctx.fillRect(left, top, Math.round(ENERGY_BAR.width * player.energy), ENERGY_BAR.height);
  }

  /** A small power meter above the player while a kick is being charged. */
  private drawChargeBar(): void {
    const { world, ctx, camera } = this;
    if (!world.charge.kind) return;

    const power = chargePower(world.charge);
    const { pos } = world.controlled;
    const left = Math.round(camera.screenX(pos.x, pos.y, CHARGE_BAR.aboveHead) - CHARGE_BAR.width / 2);
    const top = Math.round(camera.screenY(pos.x, pos.y, CHARGE_BAR.aboveHead));

    ctx.fillStyle = COLOURS.chargeBack;
    ctx.fillRect(left - 1, top - 1, CHARGE_BAR.width + 2, CHARGE_BAR.height + 2);
    ctx.fillStyle = power > 0.85 ? COLOURS.chargeFull : COLOURS.chargeFill;
    ctx.fillRect(left, top, Math.round(CHARGE_BAR.width * power), CHARGE_BAR.height);
  }
}

/** Picks the sprite direction that best matches a facing angle on the pitch. */
function animationFrame(player: Player, windingUp: boolean): number {
  switch (player.action) {
    case 'dive':
      // Springing up for a high shot; stretched out on the grass for a low one, or once landed.
      return isDivingHigh(player) ? FRAME.dive : FRAME.landed;
    case 'jump':
      return FRAME.reach;
    case 'header':
      return player.actionTime < HEADER.jumpDuration / 2 ? FRAME.headerRise : FRAME.headerHit;
    case 'slideTackle':
      return FRAME.slide;
    case 'standingTackle':
      return FRAME.tackle;
    case 'kneeSlide':
      return FRAME.slide;
    case 'jumpForJoy':
      return FRAME.reach;
  }
  if (player.kickTimer > 0) {
    return player.kickTimer > PLAYER.kickAnimationTime / 2 ? FRAME.kick : FRAME.followThrough;
  }
  if (windingUp) return FRAME.windUp;
  const speed = Math.hypot(player.vel.x, player.vel.y);
  if (speed < STANDING_SPEED) return FRAME.idle;
  // Which running cycle: a jog, a run or a sprint. `stride` counts cycles, so its fraction is how far through one they are.
  const gait = player.sprinting ? FRAME.sprint : speed < PLAYER.jogBelow ? FRAME.jog : FRAME.run;
  return gait + (Math.floor(player.stride * RUN_FRAMES) % RUN_FRAMES);
}
