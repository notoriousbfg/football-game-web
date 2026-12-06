import { PerspectiveCamera, Vector3 } from 'three';
import { HALF_LENGTH, HALF_WIDTH, REPLAY, VIEW_3D } from '../config';
import { clamp, damp, type Vec3 } from '../core/math';
import { placeReplayCamera } from '../sim/replayCamera';
import type { World } from '../sim/types';
import { toScene } from './space';

/**
 * The camera, in its three jobs:
 *
 * - The match camera sits high in the stand behind the near touchline, like
 *   the main camera of a television broadcast. It slides along with play
 *   and turns a little to keep the action in the middle.
 * - After a goal it zooms in on the scorer.
 * - The goal replay is filmed from behind the shot (the same place the 2D
 *   game works out, in sim/replayCamera.ts).
 *
 * All sizes and speeds are in VIEW_3D in config.ts.
 */
export class MatchCamera {
  readonly camera = new PerspectiveCamera(30, 1, 0.5, 2500);
  /** The spot on the grass the camera is looking at, in pitch metres. */
  readonly focus = { x: 0, y: 0 };
  private zoom = 1;
  private aspect = 1;
  private readonly lookAt = new Vector3();
  private readonly replaySpot: Vec3 = { x: 0, y: 0, z: 0 };

  setAspect(aspect: number): void {
    this.aspect = aspect;
    this.camera.aspect = aspect;
  }

  /** Call once per frame. A huge frame time means "jump straight there". */
  update(world: World, frameTime: number): void {
    if (world.phase === 'replay') this.filmReplay(world);
    else this.filmMatch(world, frameTime);
    this.camera.updateProjectionMatrix();
  }

  private filmMatch(world: World, frameTime: number): void {
    const { camera, focus } = this;
    // During an offside replay the picture is of the offender; after a goal, of the scorer.
    const scorer = world.phase === 'goal' ? world.ball.lastStriker : null;
    const subject = world.review?.offender ?? scorer ?? world.ball;
    const lead = scorer ? 0 : VIEW_3D.lead;

    // In play the picture is held back from the ends and sides of the pitch; a scorer is followed wherever they go.
    const limitX = scorer ? HALF_LENGTH : HALF_LENGTH - VIEW_3D.stopShortOfGoalLine;
    const followAcross = scorer ? 1 : VIEW_3D.followAcross;
    const targetX = clamp(subject.pos.x + subject.vel.x * lead, -limitX, limitX);
    const targetY = clamp(subject.pos.y + subject.vel.y * lead, -HALF_WIDTH, HALF_WIDTH) * followAcross;
    focus.x = damp(focus.x, targetX, VIEW_3D.stiffness, frameTime);
    focus.y = damp(focus.y, targetY, VIEW_3D.stiffness, frameTime);
    this.zoom = damp(this.zoom, scorer ? VIEW_3D.celebrationZoom : 1, 2.5, frameTime);

    toScene(camera.position, focus.x * VIEW_3D.slide, -(HALF_WIDTH + VIEW_3D.behindTouchline), VIEW_3D.height);
    camera.lookAt(toScene(this.lookAt, focus.x, focus.y, 0));
    camera.fov = (VIEW_3D.fieldOfView * this.zoom * 180) / Math.PI;
  }

  private filmReplay(world: World): void {
    const { camera, replaySpot } = this;
    const { recorder, ball } = world;
    placeReplayCamera(recorder, ball.pos.x, ball.pos.y, replaySpot);
    toScene(camera.position, replaySpot.x, replaySpot.y, replaySpot.z);
    camera.lookAt(toScene(this.lookAt, recorder.goalX, 0, REPLAY.lookAtHeight));
    // The replay's angle of view is measured side to side; the camera wants it top to bottom.
    const upAndDown = 2 * Math.atan(Math.tan(REPLAY.fieldOfView / 2) / this.aspect);
    camera.fov = (upAndDown * 180) / Math.PI;
    this.zoom = 1;
  }
}
