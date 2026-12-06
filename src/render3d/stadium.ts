import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
} from 'three';
import { seededRandom } from '../core/math';
import { BOARDS, SKIN_TONES, type Kit } from '../render/palette';
import type { World } from '../sim/types';
import { EDGE_X, EDGE_Y } from './pitch';

/**
 * Everything around the pitch: the sky, four stands with their roofs, the
 * supporters, the advertising boards and the floodlights.
 *
 * Each stand is built once, facing the same way, as if it stood alone:
 * its length running left to right, and its rows climbing away from you.
 * It is then turned and moved to its side of the pitch. That way there is
 * one description of a stand, not four.
 */

/** Sizes in metres. */
const STAND = {
  /** Gap between the advertising boards and the front row. */
  setBack: 3.5,
  /** Height of the wall in front of the first row. */
  frontWall: 1.6,
  rowDepth: 0.85,
  rowRise: 0.48,
  seatWidth: 0.56,
  /** A stairway after every this many seats. */
  blockOfSeats: 22,
  /** Rows in the main stand on the far side, and behind the goals. */
  sideRows: 26,
  endRows: 18,
  /**
   * The stand on the near side is small and has no roof, because the main
   * camera looks over the top of it: anything taller would be in the way.
   */
  nearRows: 12,
  /** The roof floats this far above the back row and reaches this far out over the seats (as a share of their depth). */
  roofAbove: 5.5,
  roofCover: 0.8,
} as const;

const CROWD = {
  /** Share of seats with nobody in them, and share of supporters in the home shirt. */
  empty: 0.1,
  inHomeColours: 0.5,
  /** When the home side scores, this share of everyone else joins in. */
  neutralsWhoCheer: 0.3,
  /** The floodlights are aimed at the pitch, so the stands are dimmer than it: colours are multiplied by this. */
  inShade: 0.65,
  colours: ['#8b8f9c', '#7d3f3a', '#3b4f80', '#8c7c40', '#5b4538', '#4a7284', '#22252e', '#c9c6ba', '#a14a4a', '#3d6b4a'],
} as const;

const BOARD = { height: 1, textHeight: 0.6, panelLength: 9 } as const;
const FLOODLIGHT = { height: 44, beyondCorner: 13 } as const;

const COLOURS = {
  concrete: '#5d6168',
  wall: '#22262e',
  roof: '#2b3038',
  roofEdge: '#d8dadc',
  pylon: '#6d737c',
} as const;

export class Stadium {
  readonly group = new Group();
  /** Shared by every supporter: how far through a jump they are, and how excited. */
  private readonly cheer = { time: { value: 0 }, amount: { value: 0 } };

  constructor(homeKit: Kit) {
    this.group.add(sky());

    const random = seededRandom(7);
    const sideLength = EDGE_X * 2 + 4;
    const endLength = EDGE_Y * 2 - 6;
    const distanceY = EDGE_Y + STAND.setBack;
    const distanceX = EDGE_X + STAND.setBack;
    // [length, rows, where its front is, quarter turns round from the near side]
    const stands: [number, number, [number, number], number][] = [
      [sideLength, STAND.nearRows, [0, distanceY], 0],
      [sideLength, STAND.sideRows, [0, -distanceY], 2],
      [endLength, STAND.endRows, [distanceX, 0], 1],
      [endLength, STAND.endRows, [-distanceX, 0], 3],
    ];
    for (const [length, rows, [x, z], turns] of stands) {
      const stand = this.stand(length, rows, rows !== STAND.nearRows, homeKit, random);
      stand.position.set(x, 0, z);
      stand.rotation.y = (turns * Math.PI) / 2;
      this.group.add(stand);
    }

    this.group.add(boards(random));
    for (const endX of [-1, 1]) {
      for (const sideZ of [-1, 1]) this.group.add(floodlight(endX, sideZ));
    }
  }

  /** Call once per frame. The home supporters are on their feet while a home goal is celebrated. */
  update(world: World, seconds: number, frameTime: number): void {
    const lastGoal = world.goals[world.goals.length - 1];
    const celebrating = (world.phase === 'goal' || world.phase === 'replay') && lastGoal?.team === 'home';
    const { amount, time } = this.cheer;
    time.value = seconds;
    amount.value += ((celebrating ? 1 : 0) - amount.value) * Math.min(1, frameTime * 3);
  }

  /**
   * One stand, built facing you: its front wall along the left-to-right
   * axis at 0, its rows climbing away behind that.
   */
  private stand(length: number, rows: number, roofed: boolean, homeKit: Kit, random: () => number): Group {
    const group = new Group();
    const depth = rows * STAND.rowDepth;
    const rise = rows * STAND.rowRise;
    const slope = Math.atan2(rise, depth);
    const slopeLength = Math.hypot(depth, rise);

    // The banked seating: one sloping slab, with the rows of seats painted on.
    const seats = new Mesh(
      new PlaneGeometry(length, slopeLength),
      new MeshStandardMaterial({ map: seatTexture(length, rows, homeKit.shirt), color: new Color().setScalar(CROWD.inShade), roughness: 0.9 }),
    );
    // Laid flat, then tipped up at the back by the slope of the rows.
    seats.rotation.x = -(Math.PI / 2 + slope);
    seats.position.set(0, STAND.frontWall + rise / 2, depth / 2);
    group.add(seats);

    const wall = new MeshStandardMaterial({ color: COLOURS.wall, roughness: 0.9 });
    const frontWall = new Mesh(new BoxGeometry(length, STAND.frontWall, 0.3), wall);
    frontWall.position.set(0, STAND.frontWall / 2, 0);
    const backHeight = STAND.frontWall + rise + (roofed ? STAND.roofAbove : 1.2);
    const backWall = new Mesh(new BoxGeometry(length, backHeight, 0.5), wall);
    backWall.position.set(0, backHeight / 2, depth + 0.25);
    group.add(frontWall, backWall);
    for (const end of [-1, 1]) {
      const sideWall = new Mesh(new BoxGeometry(0.4, backHeight, depth), wall);
      sideWall.position.set(end * (length / 2 + 0.2), backHeight / 2, depth / 2);
      group.add(sideWall);
    }

    // The roof reaches forward from the back wall, tipped up a little at the front.
    const cover = depth * STAND.roofCover;
    const roof = new Mesh(
      new BoxGeometry(length + 1.2, 0.5, cover),
      new MeshStandardMaterial({ color: COLOURS.roof, roughness: 0.6, metalness: 0.3 }),
    );
    roof.position.set(0, backHeight + 1.2, depth - cover / 2 + 0.5);
    roof.rotation.x = 0.07;
    const edge = new Mesh(
      new BoxGeometry(length + 1.2, 0.9, 0.25),
      new MeshStandardMaterial({ color: COLOURS.roofEdge, roughness: 0.5, emissive: '#aab0b8', emissiveIntensity: 0.25 }),
    );
    edge.position.set(0, backHeight + 1.2 + (cover / 2) * Math.sin(0.07), depth - cover + 0.5);
    if (roofed) group.add(roof, edge);

    group.add(...this.crowd(length, rows, homeKit, random));
    return group;
  }

  /**
   * The supporters: thousands of copies of one simple body and one head,
   * each given its own place and colour. Drawing copies of a single shape
   * ("instancing") is what lets the graphics card draw so many at once.
   */
  private crowd(length: number, rows: number, homeKit: Kit, random: () => number): InstancedMesh[] {
    const seatsPerRow = Math.floor(length / STAND.seatWidth);
    const places: { x: number; y: number; z: number; home: boolean }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let seat = 0; seat < seatsPerRow; seat++) {
        const onStairs = seat % (STAND.blockOfSeats + 2) >= STAND.blockOfSeats;
        if (onStairs || random() < CROWD.empty) continue;
        places.push({
          x: (seat + 0.5) * STAND.seatWidth - length / 2,
          y: STAND.frontWall + (row + 0.5) * STAND.rowRise,
          z: (row + 0.5) * STAND.rowDepth,
          home: random() < CROWD.inHomeColours,
        });
      }
    }

    const bodies = new InstancedMesh(new BoxGeometry(0.42, 0.62, 0.26), this.crowdMaterial(), places.length);
    const heads = new InstancedMesh(new SphereGeometry(0.12, 7, 5), this.crowdMaterial(), places.length);
    const excitement = new Float32Array(places.length);
    const timing = new Float32Array(places.length);
    const skins = Object.values(SKIN_TONES);
    const matrix = new Matrix4();
    const colour = new Color();

    places.forEach((place, i) => {
      matrix.makeTranslation(place.x, place.y + 0.42, place.z);
      bodies.setMatrixAt(i, matrix);
      matrix.makeTranslation(place.x, place.y + 0.86, place.z);
      heads.setMatrixAt(i, matrix);

      const shirt = place.home ? homeKit.shirt : CROWD.colours[Math.floor(random() * CROWD.colours.length)];
      // A little variety in brightness, so a block of home shirts isn't one flat colour.
      bodies.setColorAt(i, colour.set(shirt).multiplyScalar((0.8 + random() * 0.35) * CROWD.inShade));
      heads.setColorAt(i, colour.set(skins[Math.floor(random() * skins.length)]).multiplyScalar(CROWD.inShade));
      excitement[i] = place.home || random() < CROWD.neutralsWhoCheer ? 1 : 0;
      timing[i] = random();
    });

    for (const mesh of [bodies, heads]) {
      mesh.geometry.setAttribute('excitement', new InstancedBufferAttribute(excitement, 1));
      mesh.geometry.setAttribute('timing', new InstancedBufferAttribute(timing, 1));
      mesh.instanceMatrix.needsUpdate = true;
    }
    return [bodies, heads];
  }

  /**
   * The supporters' material. They jump when the home side scores, and with
   * thousands of them that is done on the graphics card: a few lines are
   * added to the standard material's program, lifting each copy by an
   * amount that depends on the time and on that supporter's own timing.
   */
  private crowdMaterial(): MeshLambertMaterial {
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.cheerTime = this.cheer.time;
      shader.uniforms.cheerAmount = this.cheer.amount;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float cheerTime;
          uniform float cheerAmount;
          attribute float excitement;
          attribute float timing;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float jump = abs(sin(cheerTime * (5.0 + timing * 2.0) + timing * 6.28));
          float fidget = 0.02 * sin(cheerTime * (0.6 + timing) + timing * 40.0);
          transformed.y += fidget + cheerAmount * excitement * (0.2 + 0.3 * jump);`,
        );
    };
    return material;
  }
}

/** The seating with nobody in it: rows of seats in the home colour, with stairways between the blocks. */
function seatTexture(length: number, rows: number, colour: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  const block = STAND.blockOfSeats + 2;
  canvas.width = block * 8;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = COLOURS.concrete;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = colour;
  for (let seat = 0; seat < STAND.blockOfSeats; seat++) ctx.fillRect(seat * 8 + 1, 3, 6, 10);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, 13, STAND.blockOfSeats * 8, 3);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(length / (block * STAND.seatWidth), rows);
  return texture;
}

/** The advertising boards, all the way round the grass. They glow a little, like the lit boards at real grounds. */
function boards(random: () => number): Group {
  const group = new Group();
  const shuffled = [...BOARDS].sort(() => random() - 0.5);
  let next = 0;

  // Each run of boards: where its middle is, how long it is, and how many quarter turns it is turned.
  const runs: [number, number, number, number][] = [
    [0, -EDGE_Y, EDGE_X * 2, 0],
    [0, EDGE_Y, EDGE_X * 2, 2],
    [EDGE_X, 0, EDGE_Y * 2, 1],
    [-EDGE_X, 0, EDGE_Y * 2, 3],
  ];
  for (const [x, z, length, turns] of runs) {
    const run = new Group();
    const panels = Math.round(length / BOARD.panelLength);
    const panelLength = length / panels;
    for (let i = 0; i < panels; i++) {
      const board = shuffled[next++ % shuffled.length];
      const texture = boardTexture(board.text, board.colour, 'textColour' in board ? board.textColour : '#f2efe4', panelLength);
      const panel = new Mesh(
        new BoxGeometry(panelLength, BOARD.height, 0.12),
        new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.6 }),
      );
      panel.position.set((i + 0.5) * panelLength - length / 2, BOARD.height / 2, 0);
      run.add(panel);
    }
    run.position.set(x, 0, z);
    // Built facing away from you; turned so each run's lettering faces the pitch.
    run.rotation.y = (turns * Math.PI) / 2;
    group.add(run);
  }
  return group;
}

function boardTexture(text: string, colour: string, textColour: string, length: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  const scale = 64;
  canvas.width = Math.round(length * scale);
  canvas.height = BOARD.height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = textColour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${BOARD.textHeight * scale}px system-ui, sans-serif`;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2, canvas.width * 0.9);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A floodlight on its pylon, beyond one corner of the pitch, with its bank of lamps turned towards the centre spot. */
function floodlight(endX: number, sideZ: number): Group {
  const group = new Group();
  const pylon = new Mesh(
    new CylinderGeometry(0.5, 0.9, FLOODLIGHT.height, 8),
    new MeshStandardMaterial({ color: COLOURS.pylon, roughness: 0.7, metalness: 0.4 }),
  );
  pylon.position.y = FLOODLIGHT.height / 2;

  // The lamps are brighter than white, so they bloom (see the glow pass in renderer3d.ts).
  const lamps = new Mesh(new PlaneGeometry(9, 6), new MeshBasicMaterial({ map: lampTexture(), color: new Color(6, 5.6, 5) }));
  lamps.position.y = FLOODLIGHT.height + 2;
  const frame = new Mesh(new BoxGeometry(9.6, 6.6, 0.4), new MeshStandardMaterial({ color: '#30343a' }));
  frame.position.set(0, FLOODLIGHT.height + 2, -0.25);

  group.add(pylon, frame, lamps);
  group.position.set(endX * (EDGE_X + FLOODLIGHT.beyondCorner), 0, sideZ * (EDGE_Y + FLOODLIGHT.beyondCorner));
  // Turn the whole thing so that its front (+z) faces the centre spot.
  group.rotation.y = Math.atan2(-group.position.x, -group.position.z);
  return group;
}

/** A grid of round lamps on a dark panel. */
function lampTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, 192, 128);
  ctx.fillStyle = '#ffffff';
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 6; column++) {
      ctx.beginPath();
      ctx.arc(16 + column * 32, 16 + row * 32, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * The evening sky: a huge ball round everything, painted on the inside
 * with a glow at the horizon fading up to deep blue. The colours are worked
 * out on the graphics card from how high each point is.
 */
function sky(): Mesh {
  const geometry = new SphereGeometry(900, 32, 16);
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      horizon: { value: new Color('#e08a4a') },
      low: { value: new Color('#4a3f73') },
      high: { value: new Color('#0b1230') },
    },
    vertexShader: `
      varying float height;
      void main() {
        height = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 low;
      uniform vec3 high;
      varying float height;
      void main() {
        float h = max(height, 0.0);
        vec3 colour = mix(horizon, low, smoothstep(0.0, 0.14, h));
        colour = mix(colour, high, smoothstep(0.1, 0.55, h));
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
  return new Mesh(geometry, material);
}
