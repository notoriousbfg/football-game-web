/** Helpers for drawing hard-edged pixel art, which the canvas API doesn't do by itself. */

export type Context = CanvasRenderingContext2D;

export function createCanvas(width: number, height: number): [HTMLCanvasElement, Context] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [canvas, ctx];
}

/** A line with no anti-aliasing (Bresenham's algorithm), in the current fill colour. */
export function plotLine(
  ctx: Context,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  thickness = 1,
): void {
  let x = Math.round(fromX);
  let y = Math.round(fromY);
  const endX = Math.round(toX);
  const endY = Math.round(toY);

  const dx = Math.abs(endX - x);
  const dy = -Math.abs(endY - y);
  const stepX = x < endX ? 1 : -1;
  const stepY = y < endY ? 1 : -1;
  let error = dx + dy;

  for (;;) {
    ctx.fillRect(x, y, thickness, thickness);
    if (x === endX && y === endY) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

/** Surrounds everything already drawn with a one-pixel outline, like a 16-bit sprite. */
export function addOutline(ctx: Context, colour: [number, number, number]): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const alphaAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 4 + 3];

  const edge: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alphaAt(x, y) !== 0) continue;
      if (alphaAt(x - 1, y) || alphaAt(x + 1, y) || alphaAt(x, y - 1) || alphaAt(x, y + 1)) {
        edge.push((y * width + x) * 4);
      }
    }
  }

  for (const index of edge) {
    data[index] = colour[0];
    data[index + 1] = colour[1];
    data[index + 2] = colour[2];
    data[index + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * Fills a rectangle with a chequerboard of two colours. From a distance the
 * eye blends them into a tone in between: the classic way to get soft
 * shading out of a small palette.
 */
export function dither(
  ctx: Context,
  x: number,
  y: number,
  width: number,
  height: number,
  colourA: string,
  colourB: string,
): void {
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      ctx.fillStyle = (x + column + y + row) % 2 === 0 ? colourA : colourB;
      ctx.fillRect(x + column, y + row, 1, 1);
    }
  }
}

/** A lighter (factor above 1) or darker (below 1) version of a '#rrggbb' colour. */
export function tone(colour: string, factor: number): string {
  const channel = (offset: number) => {
    const value = parseInt(colour.slice(offset, offset + 2), 16);
    return Math.max(0, Math.min(255, Math.round(value * factor)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** Digits 0-9 as 3x5 bitmaps, one string per digit, read left to right, top to bottom. */
const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001010010010',
  '111101111101111',
  '111101111001111',
];

export const DIGIT_WIDTH = 3;
export const DIGIT_HEIGHT = 5;

/** Width in pixels of a number drawn with drawNumber at scale 1. */
export function numberWidth(value: number): number {
  const digits = String(value).length;
  return digits * DIGIT_WIDTH + (digits - 1);
}

/** Draws a whole number in tiny pixel digits, in the current fill colour. */
export function drawNumber(ctx: Context, value: number, x: number, y: number, scale = 1): void {
  let left = x;
  for (const character of String(value)) {
    const bitmap = DIGITS[Number(character)];
    for (let i = 0; i < bitmap.length; i++) {
      if (bitmap[i] !== '1') continue;
      const column = i % DIGIT_WIDTH;
      const row = Math.floor(i / DIGIT_WIDTH);
      ctx.fillRect(left + column * scale, y + row * scale, scale, scale);
    }
    left += (DIGIT_WIDTH + 1) * scale;
  }
}
