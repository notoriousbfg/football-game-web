import { AI, HALF_LENGTH, HALF_WIDTH, OFFSIDE, PITCH } from '../config';
import { clamp, type Vec2 } from '../core/math';
import type { Slot } from './formations';
import { attackDirection, type Ball, type TeamId, type TeamState } from './types';

/**
 * A tactical style is a handful of numbers that say how the team's shape
 * behaves. The formation says who stands where relative to each other; the
 * style says where that shape sits on the pitch, how tightly it is squeezed,
 * and how many players leave it to hunt the ball.
 *
 * Distances are metres. "From own goal" means measured up the pitch from the
 * team's own goal line (0) to the opposition's (105).
 */
export interface Style {
  /** With the ball: distance from the back line to the front line. */
  attackSpan: number;
  /** With the ball: how far ahead of the ball the middle of the team sits. */
  attackLead: number;
  /** With the ball: share of the pitch's width the team spreads across. */
  attackWidth: number;

  /** Without the ball: distance from the back line to the front line. */
  defendSpan: number;
  /** Without the ball: how far behind the ball the middle of the team sits. */
  defendDrop: number;
  /** Without the ball: share of the pitch's width the team covers. */
  defendWidth: number;

  /**
   * The furthest from their own goal the back line will ever stand (halfway
   * is 52.5). When the rest of the team pushes on beyond what this allows,
   * the defenders hold here and the team stretches, leaving cover against
   * a counter-attack.
   */
  highestBackLine: number;

  /** How far the whole shape slides across towards the ball's side (0 = not at all, 1 = fully). */
  ballSide: number;

  /** Players who leave the shape to close down the opponent on the ball. */
  pressers: number;
  /** They only do so once the ball is within this distance of the team's own goal. */
  pressLine: number;
  /** For this long after losing the ball, `counterPressers` swarm it wherever it is. */
  counterPressTime: number;
  counterPressers: number;
}

export type StyleName = keyof typeof STYLES;

export const STYLES = {
  /**
   * Total football: a high line and the whole pitch used. Defenders push
   * right up when attacking, and two players close the ball down almost
   * everywhere.
   */
  totalFootball: {
    attackSpan: 52,
    attackLead: 12,
    attackWidth: 0.95,
    defendSpan: 36,
    defendDrop: 6,
    defendWidth: 0.72,
    highestBackLine: 54,
    ballSide: 0.35,
    pressers: 2,
    pressLine: 75,
    counterPressTime: 0,
    counterPressers: 0,
  },

  /**
   * Counterpressing: stay tight around the ball so that the moment it is
   * lost, several players can swarm it and win it straight back.
   * Once that first rush is over only one player keeps closing the ball
   * down, and nobody does deep in the other team's own third.
   */
  counterpress: {
    attackSpan: 44,
    attackLead: 10,
    attackWidth: 0.85,
    defendSpan: 30,
    defendDrop: 4,
    defendWidth: 0.55,
    highestBackLine: 46,
    ballSide: 0.5,
    pressers: 1,
    pressLine: 80,
    counterPressTime: 4,
    counterPressers: 3,
  },

  /**
   * The modern block: drop behind the ball into a narrow, compact unit and
   * wait. Only one player steps out, and only once the ball is in their half.
   */
  modernBlock: {
    attackSpan: 46,
    attackLead: 6,
    attackWidth: 0.85,
    defendSpan: 26,
    defendDrop: 18,
    defendWidth: 0.62,
    highestBackLine: 42,
    ballSide: 0.2,
    pressers: 1,
    pressLine: 55,
    counterPressTime: 0,
    counterPressers: 0,
  },
} satisfies Record<string, Style>;

/** The back line never drops closer to its own goal than this, or pushes closer to the other. */
const DEEPEST_LINE = 14;
const HIGHEST_FRONT = PITCH.length - 8;

/** How far up the pitch the ball is, measured from this team's own goal line. */
export function ballFromOwnGoal(team: TeamId, ball: Ball): number {
  return ball.pos.x * attackDirection(team) + HALF_LENGTH;
}

/** Where a formation slot should be standing right now. Writes the answer into `out`. */
export function shapePosition(team: TeamId, state: TeamState, slot: Slot, ball: Ball, out: Vec2): void {
  const { style } = state;
  const span = state.hasBall ? style.attackSpan : style.defendSpan;
  const width = state.hasBall ? style.attackWidth : style.defendWidth;

  // The shape follows the ball up and down the pitch.
  const ballDepth = ballFromOwnGoal(team, ball);
  const middle = ballDepth + (state.hasBall ? style.attackLead : -style.defendDrop);
  const wantedBackLine = clamp(middle - span / 2, DEEPEST_LINE, HIGHEST_FRONT - span);
  const frontLine = wantedBackLine + span;
  // The defenders only follow so far up the pitch. Beyond that the team stretches.
  const backLine = Math.min(wantedBackLine, style.highestBackLine);
  let fromOwnGoal = backLine + slot.depth * (frontLine - backLine);
  // Attackers hold their runs so as not to stray offside.
  if (state.hasBall) fromOwnGoal = Math.min(fromOwnGoal, state.offsideLine - OFFSIDE.safetyMargin);

  // And slides across towards the side the ball is on.
  const limitY = HALF_WIDTH - 2;
  const y = slot.side * HALF_WIDTH * width + ball.pos.y * style.ballSide;

  out.x = (fromOwnGoal - HALF_LENGTH) * attackDirection(team);
  out.y = clamp(y, -limitY, limitY);
}

/** How many players should be closing down the ball right now. */
export function pressersWanted(team: TeamId, state: TeamState, ball: Ball): number {
  const { style } = state;
  if (state.sinceLostBall < style.counterPressTime) return style.counterPressers;
  const pressers = ballFromOwnGoal(team, ball) <= style.pressLine ? style.pressers : 0;
  // Nobody is allowed to stand on the ball unchallenged, however deep the team sits.
  return ball.heldStillFor >= AI.dawdleTime ? Math.max(1, pressers) : pressers;
}
