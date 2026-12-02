import { HALF_LENGTH, HALF_WIDTH, MINIMAP, PITCH } from '../config';
import type { TeamId, World } from '../sim/types';
import { COLOURS, KITS } from './palette';
import type { Context } from './pixels';

/**
 * A see-through bird's-eye view of the whole pitch in the bottom-right
 * corner: a dot for every player and the ball, laid out the same way round
 * as the main picture (far touchline at the top).
 */

const width = Math.round(PITCH.length * MINIMAP.pixelsPerMetre);
const height = Math.round(PITCH.width * MINIMAP.pixelsPerMetre);

export function drawMinimap(ctx: Context, world: World): void {
  const left = ctx.canvas.width - width - MINIMAP.margin;
  const top = ctx.canvas.height - height - MINIMAP.marginBottom;

  /** Pitch metres to canvas pixels. */
  const mapX = (x: number) => left + Math.round((x + HALF_LENGTH) * MINIMAP.pixelsPerMetre);
  const mapY = (y: number) => top + Math.round((HALF_WIDTH - y) * MINIMAP.pixelsPerMetre);

  ctx.globalAlpha = MINIMAP.opacity;

  // Grass, then the outline, halfway line and penalty areas.
  ctx.fillStyle = COLOURS.minimapGrass;
  ctx.fillRect(left, top, width + 1, height + 1);

  ctx.fillStyle = COLOURS.line;
  outline(ctx, left, top, width, height);
  ctx.fillRect(mapX(0), top, 1, height);
  for (const end of [-1, 1]) {
    const goalLine = mapX(end * HALF_LENGTH);
    const boxEdge = mapX(end * (HALF_LENGTH - PITCH.penaltyAreaDepth));
    const boxTop = mapY(PITCH.penaltyAreaWidth / 2);
    const boxBottom = mapY(-PITCH.penaltyAreaWidth / 2);
    outline(ctx, Math.min(goalLine, boxEdge), boxTop, Math.abs(goalLine - boxEdge), boxBottom - boxTop);
  }

  // Players as small dots in their shirt colour, with a ring round the one you control.
  const dots = dotColours(world);
  for (const player of world.players) {
    const x = mapX(player.pos.x);
    const y = mapY(player.pos.y);
    if (player === world.controlled) {
      ctx.fillStyle = COLOURS.marker;
      ctx.fillRect(x - 3, y - 3, 7, 7);
    }
    ctx.fillStyle = dots[player.team];
    ctx.fillRect(x - 2, y - 2, 4, 4);
  }

  const { ball } = world;
  ctx.fillStyle = COLOURS.minimapBall;
  ctx.fillRect(mapX(ball.pos.x) - 1, mapY(ball.pos.y) - 1, 3, 3);

  ctx.globalAlpha = 1;
}

/** A one-pixel rectangle outline in the current fill colour. */
function outline(ctx: Context, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x, y, w + 1, 1);
  ctx.fillRect(x, y + h, w + 1, 1);
  ctx.fillRect(x, y, 1, h + 1);
  ctx.fillRect(x + w, y, 1, h + 1);
}

/**
 * Each side's dot colour: its shirt colour, unless the two shirts are too
 * alike to tell apart, in which case the away side is shown in the colour of
 * its stripes instead.
 */
function dotColours(world: World): Record<TeamId, string> {
  const home = KITS[world.teams.home.club].outfield;
  const away = KITS[world.teams.away.club].outfield;
  const clash = colourDistance(home.shirt, away.shirt) < 90;
  return { home: home.shirt, away: clash && away.stripes ? away.stripes : away.shirt };
}

/** How different two '#rrggbb' colours are: 0 for identical, about 440 for black against white. */
function colourDistance(a: string, b: string): number {
  const channel = (colour: string, offset: number) => parseInt(colour.slice(offset, offset + 2), 16);
  return Math.hypot(...[1, 3, 5].map((offset) => channel(a, offset) - channel(b, offset)));
}
