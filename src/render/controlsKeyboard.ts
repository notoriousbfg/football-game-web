/**
 * The drawing in the controls panel: a keyboard with the keys the game uses
 * lit up, and a pair of hands resting on it to show where yours go. The left
 * hand sits on Shift, Z, X and C (reaching across to V) with its thumb on Space; the right hand is
 * on the arrow keys.
 *
 * It is drawn as SVG (shapes described in the page, like HTML) rather than
 * on the game's canvas, so it stays sharp at any size and the panel can
 * show and hide it like any other element. Everything is measured in "key
 * units": one unit is the width of an ordinary letter key.
 */

/** Pixels per key unit, and the gap left around each key. */
const UNIT = 40;
const GAP = 2;
/** Space above the keyboard for the "MOVE / AIM" label, and below it for the hands, in key units. */
const ROOM_ABOVE = 0.2;
const ROOM_BELOW = 4.2;

const COLOURS = {
  key: '#1c2330',
  keyEdge: '#2c3646',
  keyText: '#5d6b80',
  /** Keys you play with are filled in; keys for menus are only outlined. */
  highlight: '#ffe14a',
  onHighlight: '#10141c',
  hand: '#ffffff',
} as const;
/** The hands are see-through, so the keys under them can still be read. */
const HAND_OPACITY = 0.3;
const FINGER_WIDTH = 0.6;

/** One key: what is printed on it, how many units wide it is, and a name if anything needs to find it. */
type Key = string | [text: string, width: number, name?: string];

/** The main block of keys, top row first. */
const ROWS: Key[][] = [
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', ['', 2]],
  [['', 1.5], 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', ['', 1.5]],
  [['', 1.75], 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", ['ENTER', 2.25]],
  [['SHIFT', 2.25, 'leftShift'], 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', ['', 2.75]],
  [['', 1.25], ['', 1.25], ['', 1.25], ['', 6.25, 'SPACE'], ['', 1.25], ['', 1.25], ['', 1.25], ['', 1.25]],
];
const MAIN_WIDTH = 15;

/** The arrow keys stand to the right of the main block: [name, units across, row]. */
const ARROWS: [name: string, x: number, row: number][] = [
  ['↑', MAIN_WIDTH + 1.5, 3],
  ['←', MAIN_WIDTH + 0.5, 4],
  ['↓', MAIN_WIDTH + 1.5, 4],
  ['→', MAIN_WIDTH + 2.5, 4],
];
const TOTAL_WIDTH = MAIN_WIDTH + 4;

/** Keys you play with, and the word written on each. */
const PLAY_KEYS: Record<string, string> = {
  leftShift: 'SPRINT',
  Z: 'SHOOT',
  X: 'LOB',
  C: 'PASS',
  V: 'SKILL',
  SPACE: 'SWITCH PLAYER',
  '↑': '',
  '←': '',
  '↓': '',
  '→': '',
};
/** Keys for everything else: these are explained in the list under the drawing. */
const MENU_KEYS = ['L', 'P', 'F', 'H', 'ENTER'];

/** A point on the drawing, in key units. */
type Point = [x: number, y: number];

/**
 * A hand: a palm, and fingers that each run from a knuckle on the palm to a
 * key (or to a point, for fingers that are just resting). `towards` shifts
 * where on the key a fingertip lands, for the long Space bar.
 */
interface Hand {
  palm: Point;
  /** The forearm runs from the palm off the bottom of the drawing, to this x. */
  wristX: number;
  fingers: { from: Point; to: string | Point; towards?: number }[];
}

const LEFT_HAND: Hand = {
  palm: [3.3, 7.0],
  wristX: 2.9,
  fingers: [
    { from: [2.1, 6.3], to: 'leftShift' },
    { from: [2.8, 6.0], to: 'Z' },
    { from: [3.5, 5.9], to: 'X' },
    { from: [4.2, 6.1], to: 'C' },
    // The thumb rests on the near end of the Space bar.
    { from: [4.6, 7.0], to: 'SPACE', towards: -1.4 },
  ],
};

const RIGHT_HAND: Hand = {
  palm: [16.6, 7.6],
  wristX: 17.0,
  fingers: [
    { from: [15.5, 7.6], to: [14.6, 6.5] },
    { from: [15.9, 6.8], to: '←' },
    { from: [16.6, 6.6], to: '↓' },
    { from: [17.3, 6.7], to: '→' },
    { from: [17.9, 7.0], to: [18.5, 5.9] },
  ],
};

/** Fills the given <svg> element with the keyboard and hands. */
export function drawControlsKeyboard(svg: Element): void {
  const height = ROOM_ABOVE + ROWS.length + ROOM_BELOW;
  svg.setAttribute('viewBox', `0 ${-ROOM_ABOVE * UNIT} ${TOTAL_WIDTH * UNIT} ${height * UNIT}`);

  // Where the middle of each named key is, for the fingers to find.
  const centres = new Map<string, Point>();
  // Lettering goes on last, so it is on top of the hands.
  const lettering: (() => void)[] = [];

  const drawKey = (text: string, name: string, x: number, row: number, width: number) => {
    const playing = name in PLAY_KEYS;
    const menu = MENU_KEYS.includes(name);
    centres.set(name, [x + width / 2, row + 0.5]);
    add(svg, 'rect', {
      x: x * UNIT + GAP,
      y: row * UNIT + GAP,
      width: width * UNIT - GAP * 2,
      height: UNIT - GAP * 2,
      rx: 4,
      fill: playing ? COLOURS.highlight : COLOURS.key,
      stroke: playing || menu ? COLOURS.highlight : COLOURS.keyEdge,
    });

    const colour = playing ? COLOURS.onHighlight : menu ? COLOURS.highlight : COLOURS.keyText;
    const action = PLAY_KEYS[name];
    const middle = (x + width / 2) * UNIT;
    lettering.push(() => {
      // A key with an action has its own name small at the top and the action under it.
      if (action) {
        if (text) write(svg, text, middle, (row + 0.34) * UNIT, 11, colour);
        write(svg, action, middle, (row + 0.72) * UNIT, 8.5, colour);
      } else {
        write(svg, text, middle, (row + 0.5) * UNIT, text.length > 1 ? 9 : 13, colour);
      }
    });
  };

  ROWS.forEach((keys, row) => {
    let x = 0;
    for (const key of keys) {
      const [text, width, name] = typeof key === 'string' ? [key, 1, key] : key;
      drawKey(text, name ?? text, x, row, width);
      x += width;
    }
  });
  for (const [arrow, x, row] of ARROWS) drawKey(arrow, arrow, x, row, 1);

  drawHand(svg, LEFT_HAND, centres, height);
  drawHand(svg, RIGHT_HAND, centres, height);

  for (const letter of lettering) letter();
  const [upX, upY] = centres.get('↑')!;
  write(svg, 'MOVE / AIM', upX * UNIT, (upY - 0.85) * UNIT, 11, COLOURS.highlight);
}

function drawHand(svg: Element, hand: Hand, centres: Map<string, Point>, bottom: number): void {
  // Drawn as one group, so that where fingers and palm overlap they don't show through each other.
  const group = add(svg, 'g', {
    opacity: HAND_OPACITY,
    fill: COLOURS.hand,
    stroke: COLOURS.hand,
    'stroke-linecap': 'round',
  });
  const [palmX, palmY] = hand.palm;
  add(group, 'ellipse', { cx: palmX * UNIT, cy: palmY * UNIT, rx: 1.45 * UNIT, ry: 1.2 * UNIT });
  line(group, hand.palm, [hand.wristX, bottom + 1], 2.2);

  for (const finger of hand.fingers) {
    let tip = finger.to;
    if (typeof tip === 'string') {
      // The fingertip rests a little below the middle of its key, clear of the lettering.
      const [x, y] = centres.get(tip)!;
      tip = [x + (finger.towards ?? 0), y + 0.15];
    }
    line(group, finger.from, tip, FINGER_WIDTH);
  }
}

/** A thick round-ended line between two points, `width` key units thick. */
function line(parent: Element, [x1, y1]: Point, [x2, y2]: Point, width: number): void {
  add(parent, 'line', {
    x1: x1 * UNIT,
    y1: y1 * UNIT,
    x2: x2 * UNIT,
    y2: y2 * UNIT,
    'stroke-width': width * UNIT,
  });
}

/** Text centred on a point, in pixels. */
function write(parent: Element, text: string, x: number, y: number, size: number, colour: string): void {
  const element = add(parent, 'text', {
    x,
    y,
    fill: colour,
    'font-size': size,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'letter-spacing': 0,
  });
  element.textContent = text;
}

/** Makes an SVG element with these attributes and adds it to `parent`. */
function add(parent: Element, tag: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  parent.appendChild(element);
  return element;
}
