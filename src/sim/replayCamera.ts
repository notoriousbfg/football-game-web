import { HALF_LENGTH, HALF_WIDTH, PITCH, REPLAY } from '../config';
import { clamp, lerp, type Vec2, type Vec3 } from '../core/math';

/**
 * Where the goal replay's camera stands.
 *
 * This is only geometry, with no drawing in it, and it lives with the
 * simulation because two things need it: the renderer, to film the replay,
 * and the replay itself, to try out angles beforehand and pick the one from
 * which the players hide the ball least (see chooseSwing in replay.ts).
 */

/** What the camera is placed by. The recorder has all of these. */
export interface ReplayShot {
  /** Where the ball was struck from. */
  shotFrom: Vec2;
  /** The goal line it went over is at this x. */
  goalX: number;
  /**
   * How far the camera is swung round the shot, in radians. At 0 it starts
   * directly behind the shot, in line with the goal; other angles move it
   * round to one side or the other, as if on a rope tied to the shot.
   */
  swing: number;
}

/** The camera stays this far inside the advertising boards, in metres. */
const INSIDE_BOARDS = 1;

/**
 * Works out where the camera is when the ball is at `ballX, ballY`, writing
 * the answer into `out`.
 *
 * It starts `cameraBehind` metres from the shot, and from there moves in
 * along the straight line to the middle of the goal, staying the same
 * distance behind the ball, until it is as close to the goal as it is
 * allowed to go. It comes down as it moves in.
 */
export function placeReplayCamera(shot: ReplayShot, ballX: number, ballY: number, out: Vec3): void {
  const { shotFrom, goalX, swing } = shot;

  // The direction from the middle of the goal out to the shot, along the ground.
  let outX = shotFrom.x - goalX;
  let outY = shotFrom.y;
  const shotFromGoal = Math.hypot(outX, outY);
  if (shotFromGoal < 1) {
    // Struck from on the goal line: just stand straight out from the goal.
    outX = -Math.sign(goalX);
    outY = 0;
  } else {
    outX /= shotFromGoal;
    outY /= shotFromGoal;
  }

  // Where the camera starts: behind the shot, with that direction turned by the swing.
  const cos = Math.cos(swing);
  const sin = Math.sin(swing);
  const startX = shotFrom.x + (outX * cos - outY * sin) * REPLAY.cameraBehind;
  const startY = shotFrom.y + (outX * sin + outY * cos) * REPLAY.cameraBehind;

  // The line it moves along: from the middle of the goal out to that start.
  const furthest = Math.hypot(startX - goalX, startY);
  const lineX = (startX - goalX) / furthest;
  const lineY = startY / furthest;

  // How far out from the goal the shot and the ball are, measured along that line.
  const shotAlong = (shotFrom.x - goalX) * lineX + shotFrom.y * lineY;
  const ballAlong = (ballX - goalX) * lineX + ballY * lineY;
  const behind = furthest - shotAlong;
  const nearest = Math.min(REPLAY.closestToGoal, furthest);
  const fromGoal = clamp(ballAlong + behind, nearest, furthest);

  const closeness = furthest > nearest ? (furthest - fromGoal) / (furthest - nearest) : 1;
  out.x = goalX + lineX * fromGoal;
  out.y = lineY * fromGoal;
  out.z = lerp(REPLAY.cameraHeight, REPLAY.closeHeight, closeness);
}

const start: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Whether this swing gives a picture worth having. Straight behind the shot
 * always does. A swung camera must start on the grass, must not look along
 * the goal line, and must have the shot in its picture as well as the goal.
 */
export function swingAllowed(shot: ReplayShot): boolean {
  if (shot.swing === 0) return true;
  const { shotFrom, goalX } = shot;
  // With the ball still on the spot it was struck from, the camera is at its start.
  placeReplayCamera(shot, shotFrom.x, shotFrom.y, start);

  const onTheGrass =
    Math.abs(start.x) <= HALF_LENGTH + PITCH.runoff - INSIDE_BOARDS &&
    Math.abs(start.y) <= HALF_WIDTH + PITCH.runoff - INSIDE_BOARDS;
  if (!onTheGrass) return false;

  // The angle between the goal line and the camera's line to the goal.
  const toGoalX = goalX - start.x;
  const toGoalY = -start.y;
  const fromGoalLine = Math.atan2(Math.abs(toGoalX), Math.abs(toGoalY));
  if (fromGoalLine < REPLAY.flattestView) return false;

  // The camera looks at the goal: how far off to one side of that is the shot?
  const toShotX = shotFrom.x - start.x;
  const toShotY = shotFrom.y - start.y;
  const offCentre = Math.abs(
    Math.atan2(toGoalX * toShotY - toGoalY * toShotX, toGoalX * toShotX + toGoalY * toShotY),
  );
  return offCentre <= (REPLAY.fieldOfView / 2) * REPLAY.shotWithinView;
}
