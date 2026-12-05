import { HALF_LENGTH, HALF_WIDTH, PITCH, VIEW } from '../config';
import { clamp, damp, type Vec2 } from '../core/math';

/**
 * A TV-gantry camera with real perspective.
 *
 * It sits high beyond the near touchline, looks straight across the pitch
 * and down, and slides (rather than swivels) to keep its focus point in the
 * middle of the screen. Because it never rotates, players always stand
 * upright, and anything further across the pitch is simply drawn smaller.
 *
 * Everything that draws asks this class where a pitch position (metres)
 * lands on the canvas (pixels), so the whole picture stays consistent.
 */

const sinTilt = Math.sin(VIEW.tilt);
const cosTilt = Math.cos(VIEW.tilt);
/** The lens: pixels per metre multiplied by distance from the camera. */
const focalLength = VIEW.pixelsPerMetre * VIEW.distance;
const cameraHeight = VIEW.distance * sinTilt;

export class Camera {
  /** The spot on the grass shown at the centre of the screen. */
  private focusX = 0;
  private focusY = 0;
  private width = 0;
  private height = 0;

  setViewport(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  /** Eases the focus towards a point slightly ahead of the ball (or of anything else with a position and velocity). */
  follow(ball: { pos: Vec2; vel: Vec2 }, frameTime: number): void {
    // Stop at the edges so the screen isn't half empty when the ball is in a corner.
    const halfViewX = this.width / 2 / VIEW.pixelsPerMetre;
    const halfViewY = this.height / 2 / (VIEW.pixelsPerMetre * sinTilt);
    const limitX = Math.max(0, HALF_LENGTH + PITCH.runoff + 8 - halfViewX);
    const edgeY = HALF_WIDTH + PITCH.runoff;
    // It shows more beyond the far touchline, where the stand is, than beyond the near one.
    const limitFar = Math.max(0, edgeY + VIEW.showBeyondFarSide - halfViewY);
    const limitNear = Math.max(0, edgeY + VIEW.showBeyondNearSide - halfViewY);

    const targetX = clamp(ball.pos.x + ball.vel.x * VIEW.cameraLead, -limitX, limitX);
    const targetY = clamp(ball.pos.y + ball.vel.y * VIEW.cameraLead, -limitNear, limitFar);

    // A huge frame time means "jump straight there".
    this.focusX = damp(this.focusX, targetX, VIEW.cameraStiffness, frameTime);
    this.focusY = damp(this.focusY, targetY, VIEW.cameraStiffness, frameTime);
  }

  /** Horizontal canvas position of a pitch position. */
  screenX(x: number, y: number, z = 0): number {
    return this.width / 2 + (x - this.focusX) * this.pixelsPerMetreAt(y, z);
  }

  /** Vertical canvas position of a pitch position. */
  screenY(_x: number, y: number, z = 0): number {
    const forward = y - this.cameraY();
    const up = z - cameraHeight;
    const heightInView = forward * sinTilt + up * cosTilt;
    return this.height / 2 - heightInView * this.pixelsPerMetreAt(y, z);
  }

  /** Size multiplier for a sprite standing at this position. 1 at the centre of the screen. */
  scaleAt(y: number, z = 0): number {
    return this.pixelsPerMetreAt(y, z) / VIEW.pixelsPerMetre;
  }

  private pixelsPerMetreAt(y: number, z: number): number {
    const forward = y - this.cameraY();
    const up = z - cameraHeight;
    const distanceAlongView = forward * cosTilt - up * sinTilt;
    return focalLength / distanceAlongView;
  }

  /** Where the camera itself is across the pitch (well behind the near touchline). */
  private cameraY(): number {
    return this.focusY - VIEW.distance * cosTilt;
  }
}
