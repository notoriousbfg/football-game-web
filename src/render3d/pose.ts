import { HEADER, KEEPER, PLAYER, SKILL, TACKLE } from '../config';
import { clamp, lerp, wrapAngle } from '../core/math';
import { isDivingHigh, STANDING_SPEED } from '../sim/player';
import { canShield, isHoldingOff } from '../sim/shield';
import { isHoldingInHands, type Player, type World } from '../sim/types';
import { HIP_HEIGHT } from './figure';
import type { RunningStyle } from './style';

/**
 * Poses: how a figure's joints are turned for each thing a player can be
 * doing.
 *
 * A pose is a list of angles, one or two per joint, in radians. `poseFor`
 * looks at what a player is doing right now and fills in the pose they
 * should be in. The figure then eases towards it (see figure.ts), so this
 * file never has to describe how to get from one movement to another.
 *
 * To change how a movement looks, change the numbers in its function. As a
 * guide: 0.5 is a modest bend, 1.57 is a right angle, 3.14 is all the way
 * round.
 */
export interface Pose {
  /** Each leg swung forwards (+) or back (−) from the hip, and out to the side. */
  hipL: number;
  hipR: number;
  legOutL: number;
  legOutR: number;
  /** How far each knee is bent. */
  kneeL: number;
  kneeR: number;
  /** Each foot's toes pointed down (+) or pulled up (−). */
  ankleL: number;
  ankleR: number;
  /** Each arm swung forwards and up (+) or back (−) from the shoulder: 3.14 is straight overhead. */
  shoulderL: number;
  shoulderR: number;
  /** Each arm lifted out sideways. */
  armOutL: number;
  armOutR: number;
  elbowL: number;
  elbowR: number;
  /** The chest bent forwards (+) at the waist, and turned to the left (+). */
  lean: number;
  twist: number;
  /** The head tipped forwards (+), and turned to the left (+). */
  nod: number;
  headTurn: number;
  /** The whole body tipped forwards (+) or back (−), and over onto its right side (+). */
  pitch: number;
  roll: number;
  /** How far the hips are above (+) or below (−) where they are when standing, in metres. */
  height: number;
}

/** Standing straight with the arms by the sides. Every pose starts from this. */
export const STANDING: Pose = {
  hipL: 0,
  hipR: 0,
  legOutL: 0.03,
  legOutR: 0.03,
  kneeL: 0.06,
  kneeR: 0.06,
  ankleL: 0,
  ankleR: 0,
  shoulderL: 0,
  shoulderR: 0,
  armOutL: 0.1,
  armOutR: 0.1,
  elbowL: 0.25,
  elbowR: 0.25,
  lean: 0.03,
  twist: 0,
  nod: 0,
  headTurn: 0,
  pitch: 0,
  roll: 0,
  height: 0,
};

/**
 * How the player has been moving lately, which the figure measures (see
 * figure.ts): how fast they are turning, in radians per second (+ is to
 * their left), and how fast they are gaining speed, in metres per second
 * per second (− is slowing down).
 */
export interface Motion {
  turning: number;
  speedingUp: number;
}

/** How quickly joints move towards a new pose: higher is snappier. */
const QUICKNESS = { normal: 16, kick: 34, fall: 11, gettingUp: 9 } as const;
/** How far the head will turn to watch the ball, and how close the ball must be before they look down at it. */
const HEAD = { furthestTurn: 1.15, lookDownWithin: 3 } as const;
/** A full sprint, for scaling the running stride, in metres per second. */
const FLAT_OUT = 8.5;

/**
 * Fills `pose` with the pose this player should be in, and returns how
 * quickly the figure should move into it.
 */
export function poseFor(player: Player, world: World, motion: Motion, style: RunningStyle, pose: Pose): number {
  Object.assign(pose, STANDING);

  switch (player.action) {
    case 'dive':
      dive(player, pose);
      return QUICKNESS.fall;
    case 'jump':
      reachUp(pose);
      return QUICKNESS.normal;
    case 'header':
      header(player, pose);
      return QUICKNESS.normal;
    case 'slideTackle':
      slide(pose);
      return QUICKNESS.fall;
    case 'standingTackle':
      lunge(player, pose);
      return QUICKNESS.kick;
    case 'kneeSlide':
      kneeSlide(pose);
      return QUICKNESS.fall;
    case 'jumpForJoy':
      jumpForJoy(pose);
      return QUICKNESS.normal;
    case 'stepOver':
      stepOver(player, pose);
      watchBall(player, world, pose);
      return QUICKNESS.kick;
  }

  if (player.kickTimer > 0) {
    kick(1 - player.kickTimer / PLAYER.kickAnimationTime, pose);
    return QUICKNESS.kick;
  }
  // The player you control draws their leg back while you hold a kick button.
  if (player === world.controlled && world.charge.kind !== null) {
    windUp(pose);
    watchBall(player, world, pose);
    return QUICKNESS.normal;
  }

  const speed = Math.hypot(player.vel.x, player.vel.y);
  if (speed < STANDING_SPEED) stand(player, world, pose);
  else run(player, speed, motion, style, pose);

  const { ball, restart } = world;
  if (ball.owner === player) {
    if (restart?.kind === 'throwIn') holdOverhead(pose);
    else if (!restart && isHoldingInHands(ball)) holdAtChest(pose);
    else if (speed >= STANDING_SPEED) dribble(pose);
  }
  if (world.phase === 'play') shieldAndJostle(player, world, pose);
  if (world.phase === 'goal') reactToGoal(player, world, pose);
  else watchBall(player, world, pose);
  if (player.stunTimer > 0) stumble(pose);
  return QUICKNESS.normal;
}

/**
 * Getting up off the grass. `progress` runs from 0 (just finished the slide
 * or dive) to 1 (fully up). Whatever pose they would be in is mixed with a
 * low crouch, less and less as they rise.
 */
export function getUp(pose: Pose, progress: number): number {
  const down = 1 - progress;
  pose.height -= 0.42 * down;
  pose.hipL += 1.3 * down;
  pose.hipR += 0.9 * down;
  pose.kneeL += 1.7 * down;
  pose.kneeR += 1.5 * down;
  pose.lean += 0.55 * down;
  // One hand pushes off the ground.
  pose.shoulderR += 0.5 * down;
  pose.armOutR += 0.3 * down;
  return QUICKNESS.gettingUp;
}

/** Turns the head towards the ball, as far as a neck goes, and tips it down if the ball is at their feet. */
function watchBall(player: Player, world: World, pose: Pose): void {
  const { pos } = world.ball;
  const dx = pos.x - player.pos.x;
  const dy = pos.y - player.pos.y;
  const away = Math.hypot(dx, dy);
  if (away < 0.3) return;

  const round = wrapAngle(Math.atan2(dy, dx) - player.facing) - pose.twist;
  // A ball right behind them is out of sight: they look ahead, not over one shoulder then the other.
  if (Math.abs(round) < 2.6) pose.headTurn = clamp(round, -HEAD.furthestTurn, HEAD.furthestTurn);
  // Down at a ball on the grass nearby, up at one in the air.
  const upAt = Math.atan2(pos.z - 1.6, away);
  if (away < HEAD.lookDownWithin || pos.z > 2.5) pose.nod += clamp(-upAt * 0.6, -0.5, 0.4);
}

/** After a goal: the scorers' team-mates throw their arms up; the side that let it in stand with heads down, hands on hips. */
function reactToGoal(player: Player, world: World, pose: Pose): void {
  const scored = world.goals[world.goals.length - 1]?.team === player.team;
  if (scored) {
    // Each a little differently, so they aren't in step.
    const wave = Math.sin(world.time * 7 + player.id * 1.7);
    pose.shoulderL = 2.7 + wave * 0.2;
    pose.shoulderR = 2.7 - wave * 0.2;
    pose.armOutL = pose.armOutR = 0.35;
    pose.elbowL = pose.elbowR = 0.3;
    pose.nod = -0.15;
    return;
  }
  pose.nod = 0.45;
  pose.lean += 0.12;
  pose.shoulderL = pose.shoulderR = -0.25;
  pose.armOutL = pose.armOutR = 0.55;
  pose.elbowL = pose.elbowR = 1.75;
}

/**
 * Arms in a tussle for the ball. The player on the ball puts an arm out
 * across whoever they are holding off and leans into them; the player being
 * held off gets a hand on them in return. Who is holding off whom is decided
 * by the simulation (sim/shield.ts): this only draws it.
 */
function shieldAndJostle(player: Player, world: World, pose: Pose): void {
  const owner = world.ball.owner;
  if (!owner) return;

  if (owner !== player) {
    if (player.heldBack < 1) armAcross(player, owner, 0.7, pose);
    return;
  }
  if (!canShield(world, owner)) return;
  // The nearest of the opponents being held off gets the arm.
  let nearest: Player | null = null;
  let nearestAway = Infinity;
  for (const opponent of world.players) {
    if (!isHoldingOff(owner, opponent)) continue;
    const away = Math.hypot(opponent.pos.x - owner.pos.x, opponent.pos.y - owner.pos.y);
    if (away < nearestAway) {
      nearest = opponent;
      nearestAway = away;
    }
  }
  if (nearest) armAcross(player, nearest, 1, pose);
}

/** Puts out the arm nearest `other`, pointing at them, and leans that way. `firmly` runs from 0 (barely) to 1. */
function armAcross(player: Player, other: Player, firmly: number, pose: Pose): void {
  const round = wrapAngle(Math.atan2(other.pos.y - player.pos.y, other.pos.x - player.pos.x) - player.facing);
  const onLeft = round > 0;
  // Out sideways for someone alongside; reaching forwards or back for someone ahead or behind.
  const out = lerp(0.35, 1.3, Math.abs(Math.sin(round))) * firmly;
  const swing = Math.cos(round) * 1.0 * firmly;
  if (onLeft) {
    pose.armOutL = out;
    pose.shoulderL = swing;
    pose.elbowL = 0.35;
  } else {
    pose.armOutR = out;
    pose.shoulderR = swing;
    pose.elbowR = 0.35;
  }
  // Lean into them, on bent knees.
  pose.roll += (onLeft ? -1 : 1) * 0.13 * firmly;
  pose.height -= 0.04 * firmly;
  pose.kneeL += 0.12 * firmly;
  pose.kneeR += 0.12 * firmly;
}

/** Running with the ball: shorter, lower, arms out for balance. */
function dribble(pose: Pose): void {
  pose.height -= 0.03;
  pose.lean += 0.06;
  pose.armOutL += 0.22;
  pose.armOutR += 0.22;
  pose.kneeL += 0.1;
  pose.kneeR += 0.1;
}

function stand(player: Player, world: World, pose: Pose): void {
  // Everybody breathes, each in their own time, and harder the more tired they are.
  const tired = 1 - player.energy;
  const breath = Math.sin(world.time * (1.6 + tired * 3) + player.id);
  pose.lean += breath * (0.012 + tired * 0.03);
  pose.armOutL += breath * 0.012;
  pose.armOutR += breath * 0.012;

  // Now and then the weight shifts from one leg to the other.
  const shift = Math.sin(world.time * 0.45 + player.id * 2.3);
  pose.roll = shift * 0.035;
  pose.kneeL += Math.max(0, shift) * 0.16;
  pose.kneeR += Math.max(0, -shift) * 0.16;
  pose.hipL += Math.max(0, shift) * 0.08;
  pose.hipR += Math.max(0, -shift) * 0.08;

  if (player.exhausted) {
    // Out of breath: bent over, hands on knees.
    setLegs(pose, 0.3, 0.45);
    pose.height = -0.05;
    pose.lean = 0.75 + breath * 0.05;
    pose.nod = 0.2;
    pose.shoulderL = pose.shoulderR = 0.55;
    pose.elbowL = pose.elbowR = 0.1;
  } else if (player.role === 'keeper') {
    // On their toes: knees bent, hands out in front and ready.
    setLegs(pose, 0.35, 0.6);
    pose.legOutL = pose.legOutR = 0.16;
    pose.height = -0.06;
    pose.lean = 0.25;
    pose.shoulderL = pose.shoulderR = 0.5;
    pose.armOutL = pose.armOutR = 0.45;
    pose.elbowL = pose.elbowR = 0.8;
    pose.ankleL = pose.ankleR = 0.15;
  }
}

/**
 * The running cycle. `stride` counts cycles (a step with each leg is one),
 * so its fraction says how far through the current one the player is. The
 * faster they go, the longer the stride, the higher the knees and heels,
 * and the more they lean into it.
 *
 * Players don't always run the way they face: a keeper shuffles sideways
 * along the line, a defender backs off. So the stride is split into how
 * much of the movement is forwards (legs swing front to back; backwards
 * runs the cycle in reverse) and how much is sideways (legs step out and in).
 *
 * Each player's own running style (see style.ts) then bends the cycle:
 * how they carry their arms, how upright they are, how high the knees come.
 */
function run(player: Player, speed: number, motion: Motion, style: RunningStyle, pose: Pose): void {
  const effort = clamp(speed / FLAT_OUT, 0, 1);
  const forwards = (player.vel.x * Math.cos(player.facing) + player.vel.y * Math.sin(player.facing)) / speed;
  const toLeft = (player.vel.y * Math.cos(player.facing) - player.vel.x * Math.sin(player.facing)) / speed;
  const phase = player.stride * Math.PI * 2 * (forwards < -0.3 ? -1 : 1);
  const swing = lerp(0.3, 0.95, effort) * Math.abs(forwards);
  const kneeLift = lerp(0.5, 1.75, effort) * lerp(0.5, 1, Math.abs(forwards)) * style.kneeLift;

  // Each leg swings like a pendulum, half a cycle apart, and bends most as it comes through from behind.
  const left = Math.sin(phase);
  const right = -left;
  pose.hipL = left * swing + 0.12 * effort;
  pose.hipR = right * swing + 0.12 * effort;
  pose.kneeL = 0.2 + kneeLift * Math.max(0, Math.cos(phase - 0.5));
  pose.kneeR = 0.2 + kneeLift * Math.max(0, Math.cos(phase + Math.PI - 0.5));

  // Feet: toes pushed down as the leg drives off behind, pulled up as it reaches for the ground ahead.
  pose.ankleL = left < 0 ? -left * 0.75 : -left * 0.3;
  pose.ankleR = right < 0 ? -right * 0.75 : -right * 0.3;

  // Sideways: the leading leg steps out, then the trailing one closes up.
  const sidestep = Math.abs(toLeft) * 0.42;
  pose.legOutL += sidestep * Math.max(0, toLeft > 0 ? left : -left);
  pose.legOutR += sidestep * Math.max(0, toLeft > 0 ? -right : right);

  // Arms swing against the legs, elbows bent; the shoulders turn with them and the hips against.
  const armSwing = lerp(0.3, 0.95, effort) * lerp(0.4, 1, Math.abs(forwards)) * style.armSwing;
  pose.shoulderL = -left * armSwing + 0.1 * effort;
  pose.shoulderR = left * armSwing + 0.1 * effort;
  const elbows = Math.max(0.15, lerp(0.6, 1.5, effort) + style.elbows);
  pose.elbowL = elbows + Math.max(0, -left) * 0.3 * effort;
  pose.elbowR = elbows + Math.max(0, left) * 0.3 * effort;
  pose.armOutL = pose.armOutR = style.armsOut;
  pose.twist = left * 0.2 * effort * style.twist;
  pose.nod = style.head;

  // Leaning: into the run, further when speeding up and back on the heels when stopping,
  pose.lean = (lerp(0.06, 0.26, effort) + style.lean * effort) * forwards + clamp(motion.speedingUp * 0.022, -0.3, 0.28);
  // and over into a turn, like a cyclist.
  pose.roll = clamp(-motion.turning * speed * 0.011, -0.32, 0.32) - toLeft * 0.12;
  // Up at the middle of each stride, down as a foot lands.
  pose.height = -0.035 + 0.05 * Math.abs(Math.cos(phase)) * effort * style.bounce;
}

/** Drawing the kicking leg back while a kick is being charged. */
function windUp(pose: Pose): void {
  pose.hipR = -0.75;
  pose.kneeR = 1.35;
  pose.hipL = 0.12;
  pose.kneeL = 0.25;
  pose.lean = 0.18;
  pose.twist = -0.3;
  pose.armOutL = 0.9;
  pose.shoulderL = 0.3;
  pose.shoulderR = -0.5;
  pose.ankleR = 0.7;
}

/** Swinging through the ball. `progress` runs from 0 as the foot meets it to 1 at the end of the follow-through. */
function kick(progress: number, pose: Pose): void {
  pose.hipR = lerp(0.5, 1.35, progress);
  pose.kneeR = lerp(0.5, 0.05, Math.min(1, progress * 2));
  pose.hipL = -0.2;
  pose.kneeL = 0.3;
  pose.lean = -0.08;
  pose.twist = 0.35;
  pose.armOutL = 1.0;
  pose.shoulderL = -0.4;
  pose.shoulderR = 0.5;
  pose.height = -0.03;
  // The foot is locked with the toes pointed, to strike with the laces.
  pose.ankleR = 0.8;
}

/** A standing tackle: a long step in with one leg. */
function lunge(player: Player, pose: Pose): void {
  const reach = Math.sin(clamp(player.actionTime / TACKLE.standingDuration, 0, 1) * Math.PI);
  pose.hipR = 1.15 * reach;
  pose.kneeR = 0.1;
  pose.hipL = -0.55 * reach;
  pose.kneeL = 0.55 * reach;
  pose.lean = 0.35 * reach;
  pose.height = -0.22 * reach;
  pose.armOutL = pose.armOutR = 0.6;
}

/** A sliding tackle: down on one hip, leading leg stretched out along the grass. */
function slide(pose: Pose): void {
  pose.pitch = -1.2;
  pose.roll = -0.25;
  pose.height = 0.2 - HIP_HEIGHT;
  pose.hipR = 0.38;
  pose.kneeR = 0.02;
  pose.hipL = 0.1;
  pose.kneeL = 1.7;
  pose.lean = 0.6;
  pose.shoulderL = -0.9;
  pose.shoulderR = -0.5;
  pose.armOutL = 0.5;
  pose.armOutR = 0.7;
  pose.ankleR = -0.2;
  pose.ankleL = 0.6;
}

/** A keeper's dive: full stretch to whichever side they are travelling. */
function dive(player: Player, pose: Pose): void {
  // Which side they are going: is their movement to the right of the way they face?
  const toRight = player.vel.x * Math.sin(player.facing) - player.vel.y * Math.cos(player.facing);
  const side = toRight >= 0 ? 1 : -1;
  const inFlight = isDivingHigh(player);
  const landed = player.actionTime > KEEPER.diveAirTime * 0.55 || !inFlight;

  pose.roll = side * (inFlight ? 1.15 : 1.45);
  pose.height = landed && !inFlight ? 0.24 - HIP_HEIGHT : -0.25;
  pose.shoulderL = pose.shoulderR = 2.95;
  pose.elbowL = pose.elbowR = 0.12;
  pose.armOutL = pose.armOutR = 0.12;
  // The lower leg trails, the upper one kicks up a little.
  pose.hipL = side > 0 ? 0.5 : 0.05;
  pose.hipR = side > 0 ? 0.05 : 0.5;
  pose.kneeL = pose.kneeR = 0.45;
  pose.ankleL = pose.ankleR = 0.7;
}

/** A keeper going straight up for a high ball. */
function reachUp(pose: Pose): void {
  pose.shoulderL = pose.shoulderR = 3.0;
  pose.elbowL = pose.elbowR = 0.1;
  pose.armOutL = pose.armOutR = 0.15;
  pose.hipL = 0.25;
  pose.kneeL = 0.6;
  pose.ankleL = pose.ankleR = 0.7;
  pose.nod = -0.3;
}

/** A header: arching back on the way up, then snapping the head and chest through the ball. */
function header(player: Player, pose: Pose): void {
  const rising = player.actionTime < HEADER.jumpDuration / 2;
  pose.lean = rising ? -0.28 : 0.5;
  pose.nod = rising ? -0.25 : 0.45;
  pose.shoulderL = pose.shoulderR = rising ? -0.5 : 0.4;
  pose.armOutL = pose.armOutR = 0.75;
  pose.elbowL = pose.elbowR = 0.9;
  setLegs(pose, rising ? 0.1 : 0.45, rising ? 0.7 : 0.5);
  pose.ankleL = pose.ankleR = 0.6;
}

/** A step-over: each foot in turn circles round the front of the ball. */
function stepOver(player: Player, pose: Pose): void {
  const swing = Math.sin((player.actionTime / SKILL.duration) * SKILL.stepOvers * Math.PI);
  pose.hipL = Math.max(0, swing) * 0.7;
  pose.hipR = Math.max(0, -swing) * 0.7;
  pose.legOutL = Math.max(0, swing) * 0.5;
  pose.legOutR = Math.max(0, -swing) * 0.5;
  pose.kneeL = pose.kneeR = 0.35;
  pose.height = -0.06;
  pose.lean = 0.15;
  pose.armOutL = pose.armOutR = 0.5;
}

/** Celebrating: one fist punching the air, knees tucked up. */
function jumpForJoy(pose: Pose): void {
  pose.shoulderR = 3.0;
  pose.elbowR = 0.15;
  pose.shoulderL = 0.4;
  pose.elbowL = 1.6;
  setLegs(pose, 0.5, 1.2);
  pose.lean = -0.1;
  pose.nod = -0.2;
  pose.ankleL = pose.ankleR = 0.7;
}

/** Celebrating: sliding on the knees, leaning back, arms flung wide. */
function kneeSlide(pose: Pose): void {
  // Thighs slope forwards down to the knees; shins lie back along the grass.
  const thigh = 0.5;
  pose.pitch = -0.3;
  pose.hipL = pose.hipR = thigh + pose.pitch;
  pose.kneeL = pose.kneeR = thigh + Math.PI / 2;
  pose.height = 0.39 + 0.06 - HIP_HEIGHT;
  pose.lean = -0.1;
  pose.nod = -0.3;
  pose.armOutL = pose.armOutR = 1.9;
  pose.elbowL = pose.elbowR = 0.2;
  // Feet laid flat behind.
  pose.ankleL = pose.ankleR = 1.2;
}

/** A throw-in: the ball held in both hands above the head. */
function holdOverhead(pose: Pose): void {
  pose.shoulderL = pose.shoulderR = 2.8;
  pose.elbowL = pose.elbowR = 0.7;
  pose.armOutL = pose.armOutR = -0.1;
}

/** A keeper with the ball in their hands. */
function holdAtChest(pose: Pose): void {
  pose.shoulderL = pose.shoulderR = 0.75;
  pose.elbowL = pose.elbowR = 1.1;
  pose.armOutL = pose.armOutR = -0.12;
}

/** Just been tackled: off balance for a moment. */
function stumble(pose: Pose): void {
  pose.lean += 0.4;
  pose.armOutL = 0.9;
  pose.armOutR = 0.7;
  pose.height -= 0.08;
}

/** Bends both legs the same: thighs forward by `hip`, knees bent by `knee`. */
function setLegs(pose: Pose, hip: number, knee: number): void {
  pose.hipL = pose.hipR = hip;
  pose.kneeL = pose.kneeR = knee;
}
