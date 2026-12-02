import { HALF_LENGTH, HALF_WIDTH, PITCH } from '../config';
import { wrapAngle } from '../core/math';

/** A straight piece of white line on the grass: [fromX, fromY, toX, toY] in metres. */
export type Segment = readonly [number, number, number, number];

/** Curves are approximated by straight pieces about this long. */
const ARC_STEP = 0.8;

/** Every pitch marking as a flat list of straight segments. Built once. */
export function createMarkings(): Segment[] {
  const segments: Segment[] = [];

  const line = (x0: number, y0: number, x1: number, y1: number) => {
    segments.push([x0, y0, x1, y1]);
  };
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    line(x0, y0, x1, y0);
    line(x1, y0, x1, y1);
    line(x1, y1, x0, y1);
    line(x0, y1, x0, y0);
  };
  const arc = (cx: number, cy: number, radius: number, from: number, to: number) => {
    const pieces = Math.max(6, Math.ceil((Math.abs(to - from) * radius) / ARC_STEP));
    for (let i = 0; i < pieces; i++) {
      const a0 = from + ((to - from) * i) / pieces;
      const a1 = from + ((to - from) * (i + 1)) / pieces;
      line(
        cx + Math.cos(a0) * radius,
        cy + Math.sin(a0) * radius,
        cx + Math.cos(a1) * radius,
        cy + Math.sin(a1) * radius,
      );
    }
  };
  const spot = (x: number, y: number) => line(x - 0.15, y, x + 0.15, y);

  box(-HALF_LENGTH, -HALF_WIDTH, HALF_LENGTH, HALF_WIDTH);
  line(0, -HALF_WIDTH, 0, HALF_WIDTH);
  arc(0, 0, PITCH.centreCircleRadius, 0, Math.PI * 2);
  spot(0, 0);

  // The arc on the edge of each penalty area is the part of a circle round
  // the penalty spot that falls outside the area.
  const arcHalfAngle = Math.acos(
    (PITCH.penaltyAreaDepth - PITCH.penaltySpotDistance) / PITCH.centreCircleRadius,
  );

  for (const end of [-1, 1]) {
    const goalLine = end * HALF_LENGTH;
    const penaltyEdge = goalLine - end * PITCH.penaltyAreaDepth;
    const goalAreaEdge = goalLine - end * PITCH.goalAreaDepth;
    box(goalLine, -PITCH.penaltyAreaWidth / 2, penaltyEdge, PITCH.penaltyAreaWidth / 2);
    box(goalLine, -PITCH.goalAreaWidth / 2, goalAreaEdge, PITCH.goalAreaWidth / 2);

    const spotX = goalLine - end * PITCH.penaltySpotDistance;
    spot(spotX, 0);
    const towardsCentre = end === 1 ? Math.PI : 0;
    arc(spotX, 0, PITCH.centreCircleRadius, towardsCentre - arcHalfAngle, towardsCentre + arcHalfAngle);

    for (const side of [-1, 1]) {
      // Quarter circle at each corner, from the goal line round to the touchline.
      const alongGoalLine = Math.atan2(-side, 0);
      const alongTouchline = Math.atan2(0, -end);
      const sweep = wrapAngle(alongTouchline - alongGoalLine);
      arc(goalLine, side * HALF_WIDTH, PITCH.cornerArcRadius, alongGoalLine, alongGoalLine + sweep);
    }
  }

  return segments;
}
