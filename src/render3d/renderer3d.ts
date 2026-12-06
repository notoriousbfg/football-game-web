import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { VIEW } from '../config';
import { drawMinimap } from '../render/minimap';
import { NetRipple } from '../render/netRipple';
import { COLOURS, matchKits } from '../render/palette';
import { chargePower } from '../sim/actions';
import type { World } from '../sim/types';
import { BallModel } from './ball';
import { Figure } from './figure';
import { Goals } from './goals';
import { Markers } from './markers';
import { MatchCamera } from './matchCamera';
import { createPitch } from './pitch';
import { toScene } from './space';
import { Stadium } from './stadium';

/**
 * Draws the match in 3D, using the three.js library.
 *
 * Like the 2D renderer it only reads the simulation and never changes it,
 * so the two are interchangeable: the same match can be drawn by either.
 *
 * The picture is a "scene": a collection of solid shapes, each with a
 * position and a material, plus lights and a camera. Each frame this class
 * moves the shapes to match the simulation and asks three.js to draw the
 * scene. The parts are in their own files:
 *
 *   pitch.ts     the grass and its lines        figure.ts  a player's body
 *   stadium.ts   stands, crowd, boards, sky     pose.ts    how it moves
 *   goals.ts     goal frames and nets           ball.ts    the ball
 *   markers.ts   rings, arrows and stars        matchCamera.ts  the camera
 */

/** The floodlights: four, one beyond each corner. Each is [towards +x or −x, towards the far or near side]. */
const FLOODLIGHT_CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
const LIGHTING = {
  /** Brightness of each floodlight, and of the soft light from the sky that fills the shadows. */
  floodlight: 1.25,
  sky: 0.75,
  skyColour: '#9fb0e0',
  groundColour: '#6f8263',
  /** How steeply the floodlights shine down: higher makes shorter shadows. */
  steepness: 0.95,
  /** Shadows are only worked out within this many metres of where the camera is looking, */
  shadowReach: 34,
  /** in this much detail (pixels along each side of each light's shadow picture). */
  shadowDetail: 2048,
  /** Overall brightness of the finished picture. */
  exposure: 1.05,
  /** Very bright things glow: how strongly, how widely, and how bright they must be. */
  glow: { strength: 0.3, radius: 0.5, above: 1.1 },
  haze: { colour: '#1b2036', from: 150, to: 900 },
} as const;

const ENERGY_BAR = { width: 44, height: 5, belowFeet: 16 } as const;
const CHARGE_BAR = { width: 44, height: 7, aboveHead: 0.5 } as const;

export class Renderer3D {
  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly glow: UnrealBloomPass;
  private readonly scene = new Scene();
  private readonly view = new MatchCamera();
  private readonly lights: DirectionalLight[] = [];
  private readonly netRipple = new NetRipple();
  private readonly stadium: Stadium;
  private readonly goals: Goals;
  private readonly ball: BallModel;
  private readonly figures: Figure[];
  private readonly markers: Markers;
  /** Flat drawings on top of the 3D picture: the power and energy bars and the minimap. */
  private readonly overlay: CanvasRenderingContext2D;
  private readonly point = new Vector3();
  private started = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly world: World,
  ) {
    // The page's styles keep the 2D game's pixels hard-edged; this picture wants them smooth.
    canvas.style.imageRendering = 'auto';
    const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHTING.exposure;
    this.renderer = renderer;

    const { scene } = this;
    scene.fog = new Fog(LIGHTING.haze.colour, LIGHTING.haze.from, LIGHTING.haze.to);
    scene.background = new Color(LIGHTING.haze.colour);
    this.addLights();

    const kits = matchKits(world.teams.home.club, world.teams.away.club);
    this.stadium = new Stadium(kits.home.outfield);
    this.goals = new Goals(this.netRipple);
    this.ball = new BallModel(world.ball);
    this.figures = world.players.map((player) => {
      const kit = player.role === 'keeper' ? kits[player.team].keeper : kits[player.team].outfield;
      return new Figure(player, kit);
    });
    this.markers = new Markers(world, this.figures);

    scene.add(createPitch(renderer.capabilities.getMaxAnisotropy()));
    scene.add(this.stadium.group, this.goals.group, this.ball.mesh, this.markers.group);
    for (const figure of this.figures) scene.add(figure.root);

    // The picture is drawn in stages: the scene, then a glow round anything very bright, then the final colours.
    const smooth = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, smooth);
    const { glow } = LIGHTING;
    this.glow = new UnrealBloomPass(new Vector2(1, 1), glow.strength, glow.radius, glow.above);
    this.composer.addPass(new RenderPass(scene, this.view.camera));
    this.composer.addPass(this.glow);
    this.composer.addPass(new OutputPass());

    this.overlay = createOverlay(canvas);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  render(frameTime: number): void {
    const { world } = this;
    const seconds = performance.now() / 1000;

    this.netRipple.update(world);
    this.goals.update();
    this.stadium.update(world, seconds, frameTime);
    for (const figure of this.figures) figure.update(world, frameTime);
    this.ball.update();
    this.markers.update(seconds);

    // On the first frame the camera starts where it should be, rather than gliding there.
    this.view.update(world, this.started ? frameTime : Infinity);
    this.started = true;
    this.aimShadows();

    this.composer.render();
    this.drawOverlay();
  }

  /**
   * Four floodlights, each casting its own shadow, which is what gives
   * players under lights their four-pointed shadow. A soft light from the
   * sky stops the shadows being black.
   */
  private addLights(): void {
    this.scene.add(new HemisphereLight(LIGHTING.skyColour, LIGHTING.groundColour, LIGHTING.sky));
    for (let i = 0; i < FLOODLIGHT_CORNERS.length; i++) {
      const light = new DirectionalLight('#fff6e8', LIGHTING.floodlight);
      light.castShadow = true;
      const { shadow } = light;
      shadow.mapSize.setScalar(LIGHTING.shadowDetail);
      const reach = LIGHTING.shadowReach;
      shadow.camera.left = shadow.camera.bottom = -reach;
      shadow.camera.right = shadow.camera.top = reach;
      shadow.camera.near = 10;
      shadow.camera.far = 400;
      // Stops surfaces shading themselves in stripes.
      shadow.bias = -0.0004;
      shadow.normalBias = 0.03;
      this.lights.push(light);
      this.scene.add(light, light.target);
    }
  }

  /**
   * Shadows are only worked out for a patch of the pitch, to keep them
   * sharp. This moves that patch (and with it each light, which keeps
   * shining from the same direction) to wherever the camera is looking.
   */
  private aimShadows(): void {
    const { world } = this;
    // The replay looks at the goal mouth; the match camera at its focus.
    const x = world.phase === 'replay' ? world.recorder.goalX * 0.8 : this.view.focus.x;
    const y = world.phase === 'replay' ? 0 : this.view.focus.y;

    this.lights.forEach((light, i) => {
      const [alongPitch, acrossPitch] = FLOODLIGHT_CORNERS[i];
      toScene(light.target.position, x, y, 0);
      toScene(light.position, x + alongPitch * 120, y + acrossPitch * 100, 150 * LIGHTING.steepness);
    });
  }

  /** The bars that belong to the player you control, and the minimap. */
  private drawOverlay(): void {
    const { overlay: ctx, world } = this;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (world.phase === 'replay') return;

    const player = world.controlled;
    const figure = this.figures[world.players.indexOf(player)];

    // Sprint energy, under their feet whenever it isn't full.
    if (player.energy < 1) {
      const [x, y] = this.onScreen(player.pos.x, player.pos.y, 0);
      bar(ctx, x, y + ENERGY_BAR.belowFeet, ENERGY_BAR, player.energy, player.exhausted ? COLOURS.energyEmpty : COLOURS.energy);
    }
    // A power meter above their head while a kick is being charged.
    if (world.charge.kind) {
      const power = chargePower(world.charge);
      const [x, y] = this.onScreen(player.pos.x, player.pos.y, figure.headHeight + CHARGE_BAR.aboveHead);
      bar(ctx, x, y, CHARGE_BAR, power, power > 0.85 ? COLOURS.chargeFull : COLOURS.chargeFill);
    }
    drawMinimap(ctx, world);
  }

  /** Where a pitch position appears on the overlay, in its pixels. */
  private onScreen(x: number, y: number, z: number): [number, number] {
    const point = toScene(this.point, x, y, z).project(this.view.camera);
    const { width, height } = this.overlay.canvas;
    return [((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height];
  }

  /** Fits the picture to the window. On very sharp screens it is drawn at up to twice the window's size in pixels. */
  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const sharpness = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(sharpness);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(sharpness);
    this.composer.setSize(width, height);
    this.view.setAspect(width / height);

    // The overlay keeps the 2D game's scale, so the minimap and bars come out the size they were designed at.
    const overlay = this.overlay.canvas;
    const scale = Math.max(0.5, height / VIEW.targetHeight);
    overlay.width = Math.ceil(width / scale);
    overlay.height = Math.ceil(height / scale);
  }
}

/** A second, see-through canvas laid exactly over the 3D one, for flat drawing. */
function createOverlay(game: HTMLCanvasElement): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  game.after(canvas);
  return canvas.getContext('2d')!;
}

/** A small meter centred on a point: a dark backing with a coloured bar filling it from the left. */
function bar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: { width: number; height: number },
  filled: number,
  colour: string,
): void {
  const left = Math.round(x - size.width / 2);
  const top = Math.round(y);
  ctx.fillStyle = COLOURS.chargeBack;
  ctx.fillRect(left - 2, top - 2, size.width + 4, size.height + 4);
  ctx.fillStyle = colour;
  ctx.fillRect(left, top, Math.round(size.width * filled), size.height);
}
