import { HALF_LENGTH, REPLAY } from '../config';
import type { Intent } from '../core/input';
import { clamp, lerp, type Vec2 } from '../core/math';
import type { Player, World } from './types';

/**
 * The goal replay.
 *
 * While the match is being played, a recorder keeps the last few seconds:
 * where everyone and the ball were, many times a second. After a goal, the
 * game stops simulating and instead puts everyone back through those
 * recorded positions in slow motion. The renderer draws the world as it
 * finds it, only from a different camera: one behind where the shot was
 * struck (see render/shotView.ts).
 *
 * The recording is one long array of numbers that is written round and
 * round (a "ring buffer"), so recording never creates anything new to be
 * cleaned up while the match is running.
 */

/** What is stored for each player in each frame. */
const PLAYER_FIELDS = 10;
/** The ball's x, y and z come after the players. */
const BALL_FIELDS = 3;

const ACTIONS: Player['action'][] = ['none', 'standingTackle', 'slideTackle', 'dive', 'jump'];

export interface Recorder {
  frames: Float32Array;
  /** Numbers in one frame, and how many frames the array holds. */
  frameSize: number;
  capacity: number;
  /** Frames recorded since the match began. Frame n lives at slot n % capacity. */
  recorded: number;
  /** The oldest frame worth showing: nothing from before the last kick-off. */
  firstFrame: number;
  /** Seconds since the last frame was recorded. */
  sinceFrame: number;
  /** The frame in which an outfield player last struck the ball. */
  strikeFrame: number;
  /** The frame in which the last goal went in. */
  goalFrame: number;
  /** Where the ball was struck from for that goal: the replay camera stands behind this spot, */
  shotFrom: Vec2;
  /** looking at the goal it went into, whose goal line is at this x. */
  goalX: number;
  /** While a replay is showing: the frames it runs between, and seconds of it shown so far. */
  from: number;
  to: number;
  shownFor: number;
}

export function createRecorder(playerCount: number): Recorder {
  const frameSize = playerCount * PLAYER_FIELDS + BALL_FIELDS;
  const capacity = Math.ceil(REPLAY.keep * REPLAY.framesPerSecond);
  return {
    frames: new Float32Array(frameSize * capacity),
    frameSize,
    capacity,
    recorded: 0,
    firstFrame: 0,
    sinceFrame: 0,
    strikeFrame: 0,
    goalFrame: 0,
    shotFrom: { x: 0, y: 0 },
    goalX: HALF_LENGTH,
    from: 0,
    to: 0,
    shownFor: 0,
  };
}

/** Forgets everything so far: called at each kick-off, so a replay never shows the players jumping into position. */
export function resetRecording(world: World): void {
  world.recorder.firstFrame = world.recorder.recorded;
}

/** Call every step while the ball is live or a goal is being celebrated. */
export function record(world: World, dt: number): void {
  const recorder = world.recorder;
  recorder.sinceFrame += dt;
  if (recorder.sinceFrame < 1 / REPLAY.framesPerSecond) return;
  recorder.sinceFrame = 0;

  const { frames } = recorder;
  let at = (recorder.recorded % recorder.capacity) * recorder.frameSize;
  for (const player of world.players) {
    frames[at++] = player.pos.x;
    frames[at++] = player.pos.y;
    frames[at++] = player.vel.x;
    frames[at++] = player.vel.y;
    frames[at++] = player.facing;
    frames[at++] = ACTIONS.indexOf(player.action);
    frames[at++] = player.actionTime;
    frames[at++] = player.kickTimer;
    frames[at++] = player.distanceRun;
    frames[at++] = player.diveHeight;
  }
  frames[at++] = world.ball.pos.x;
  frames[at++] = world.ball.pos.y;
  frames[at++] = world.ball.pos.z;
  recorder.recorded++;
}

/** Call whenever the ball is kicked, headed or deflected: the last one before a goal is the shot. */
export function noteStrike(world: World): void {
  // A keeper's parry isn't what the replay should be filmed from behind.
  if (world.ball.lastKicker?.role !== 'keeper') world.recorder.strikeFrame = world.recorder.recorded;
}

/** Call when a goal goes in, so the replay knows which moment to build up to. */
export function markGoal(world: World): void {
  world.recorder.goalFrame = world.recorder.recorded;
  world.recorder.goalX = Math.sign(world.ball.pos.x) * HALF_LENGTH;
}

/** Switches the game over to showing the goal again. */
export function startReplay(world: World): void {
  const recorder = world.recorder;
  const fps = REPLAY.framesPerSecond;
  const oldest = Math.max(recorder.firstFrame, recorder.recorded - recorder.capacity);
  const last = recorder.recorded - 1;

  // The shot: the last strike before the goal, unless that was too long ago to be one.
  const wasAShot = recorder.goalFrame - recorder.strikeFrame <= REPLAY.longestFlight * fps;
  const shotFrame = wasAShot ? recorder.strikeFrame : recorder.goalFrame - REPLAY.beforeShot * fps;
  const shownFrom = clamp(shotFrame, oldest, last);

  // Where the ball was at that moment, read back out of the recording.
  const ballAt = (shownFrom % recorder.capacity) * recorder.frameSize + world.players.length * PLAYER_FIELDS;
  recorder.shotFrom.x = recorder.frames[ballAt];
  recorder.shotFrom.y = recorder.frames[ballAt + 1];

  recorder.from = Math.max(oldest, shownFrom - REPLAY.beforeShot * fps);
  recorder.to = Math.min(last, recorder.goalFrame + REPLAY.after * fps);
  recorder.shownFor = 0;

  world.phase = 'replay';
  world.message = '';
  world.charge.kind = null;
  world.passTarget = null;
}

/**
 * Advances the replay by one step. Returns true when it is over: either it
 * has reached the end, or Space was pressed to skip it.
 */
export function updateReplay(world: World, intent: Intent, dt: number): boolean {
  const recorder = world.recorder;
  recorder.shownFor += dt;

  const position = recorder.from + recorder.shownFor * REPLAY.speed * REPLAY.framesPerSecond;
  const skipped = recorder.shownFor > REPLAY.skipAfter && intent.switchPlayer;
  if (position >= recorder.to || skipped) return true;

  showFrame(world, Math.floor(position), position % 1);
  return false;
}

/**
 * Puts everyone where they were in a recorded frame. Positions are blended
 * with the next frame (`blend` from 0 to 1) so slow motion stays smooth.
 */
function showFrame(world: World, frame: number, blend: number): void {
  const { frames, frameSize, capacity } = world.recorder;
  let at = (frame % capacity) * frameSize;
  let next = ((frame + 1) % capacity) * frameSize;

  for (const player of world.players) {
    player.pos.x = lerp(frames[at], frames[next], blend);
    player.pos.y = lerp(frames[at + 1], frames[next + 1], blend);
    player.vel.x = frames[at + 2];
    player.vel.y = frames[at + 3];
    player.facing = frames[at + 4];
    player.action = ACTIONS[frames[at + 5]];
    player.actionTime = frames[at + 6];
    player.kickTimer = frames[at + 7];
    player.distanceRun = frames[at + 8];
    player.diveHeight = frames[at + 9];
    at += PLAYER_FIELDS;
    next += PLAYER_FIELDS;
  }

  const { ball } = world;
  ball.owner = null;
  ball.pos.x = lerp(frames[at], frames[next], blend);
  ball.pos.y = lerp(frames[at + 1], frames[next + 1], blend);
  ball.pos.z = lerp(frames[at + 2], frames[next + 2], blend);
  ball.vel.x = ball.vel.y = ball.vel.z = 0;
}
