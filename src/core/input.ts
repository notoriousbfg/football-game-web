import type { Vec2 } from './math';

/**
 * What the person at the keyboard wants to happen this simulation step.
 * The simulation only ever sees this, never raw key events, so a gamepad
 * or an AI could produce the same structure later.
 */
export interface Intent {
  /** Direction on the pitch: +x is up-field, +y is towards the far touchline. Length 0 or 1. */
  move: Vec2;
  /** Kick buttons: true for as long as the key is held (a quick tap still counts for one step). */
  pass: boolean;
  lob: boolean;
  shoot: boolean;
  /** True while either Shift key is held. */
  sprint: boolean;
  /** The actions below are true for a single step when the key is first pressed. */
  /** Shares the shoot key: a fresh press of it, for tackling when you don't have the ball. */
  tackle: boolean;
  switchPlayer: boolean;
  /** Shares the shoot key: a fresh press of it, for heading a ball in the air. */
  head: boolean;
  /** A skill move with the ball, or a celebration after scoring. */
  skill: boolean;
}

const KEYS = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  pass: 'KeyC',
  lob: 'KeyX',
  /** Also tackles when you don't have the ball, and heads a ball in the air. */
  shoot: 'KeyZ',
  switchPlayer: 'Space',
  /** A skill move with the ball; a celebration after you score. */
  skill: 'KeyV',
} as const;

/** Either Shift key sprints. */
const SPRINT_KEYS = ['ShiftLeft', 'ShiftRight'];

const GAME_KEYS: ReadonlySet<string> = new Set([...Object.values(KEYS), ...SPRINT_KEYS]);

export class Keyboard {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly intent: Intent = {
    move: { x: 0, y: 0 },
    pass: false,
    lob: false,
    shoot: false,
    sprint: false,
    tackle: false,
    switchPlayer: false,
    head: false,
    skill: false,
  };

  constructor(target: Window) {
    target.addEventListener('keydown', (event) => {
      if (!GAME_KEYS.has(event.code)) return;
      event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.held.add(event.code);
    });
    target.addEventListener('keyup', (event) => this.held.delete(event.code));
    target.addEventListener('blur', () => {
      this.held.clear();
      this.pressed.clear();
    });
  }

  /**
   * Reads the current intent. Key presses are remembered until the next
   * read and then forgotten, so even a tap shorter than one simulation step
   * is seen exactly once.
   */
  sample(): Intent {
    const { intent, held, pressed } = this;

    let x = Number(held.has(KEYS.right)) - Number(held.has(KEYS.left));
    let y = Number(held.has(KEYS.up)) - Number(held.has(KEYS.down));
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    intent.move.x = x;
    intent.move.y = y;

    intent.pass = held.has(KEYS.pass) || pressed.has(KEYS.pass);
    intent.lob = held.has(KEYS.lob) || pressed.has(KEYS.lob);
    intent.shoot = held.has(KEYS.shoot) || pressed.has(KEYS.shoot);
    intent.sprint = SPRINT_KEYS.some((key) => held.has(key));
    intent.tackle = pressed.has(KEYS.shoot);
    intent.switchPlayer = pressed.has(KEYS.switchPlayer);
    intent.head = pressed.has(KEYS.shoot);
    intent.skill = pressed.has(KEYS.skill);
    pressed.clear();

    return intent;
  }
}
