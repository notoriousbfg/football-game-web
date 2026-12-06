import type { Appearance, Attributes, SquadPlayer } from './attributes';
import { HALF_LENGTH, PITCH, type SKILLS } from '../config';
import type { FormationName, Slot } from './formations';
import type { Recorder } from './replay';
import type { Style } from './tactics';
import type { Vec2, Vec3 } from '../core/math';

export type TeamId = 'home' | 'away';
export const TEAM_IDS: readonly TeamId[] = ['home', 'away'];
export type Role = 'outfield' | 'keeper';
export type KickKind = 'pass' | 'lob' | 'shoot' | 'through';
export type RestartKind = 'kickOff' | 'throwIn' | 'goalKick' | 'corner' | 'freeKick';

/** What a computer-controlled outfield player is currently trying to do (see ai.ts). */
export type Job = 'shape' | 'mark' | 'run' | 'recover' | 'chase' | 'press';

/** The attacking run a player is on, if any (see attack.ts). */
export type AttackMove = 'none' | 'overlap' | 'short' | 'decoy' | 'cross' | 'edge';

export type Skill = (typeof SKILLS)[keyof typeof SKILLS];

export interface Player {
  id: number;
  /**
   * Who this is: their entry in data/squads.json. The next few fields are
   * copied from it. A substitution swaps all of them for someone else's,
   * while the place on the pitch stays the same (see lineup.ts).
   */
  profile: SquadPlayer;
  /** Shirt number. */
  number: number;
  name: string;
  look: Appearance;
  attributes: Attributes;
  /** The average of the attributes, as a whole number. */
  overall: number;
  /** One of the team's stand-out players. */
  star: boolean;
  team: TeamId;
  role: Role;
  pos: Vec2;
  vel: Vec2;
  /** Direction the body points, as an angle on the pitch (0 = towards +x). */
  facing: number;
  /** This player's place in the formation. Keepers have none. */
  slot: Slot | null;
  /** Set by the team's plan each step: what to do and where to go. */
  job: Job;
  /** Holding the shape: true while standing in position, waiting for it to move far enough to follow. */
  settled: boolean;
  move: AttackMove;
  goTo: Vec2;
  /** Seconds before a computer-controlled player may attempt another tackle. */
  tackleCooldown: number;
  /** Match fitness: starts at 1 and wears down as the match goes on. */
  fitness: number;
  /** Energy for sprinting: 1 = full, 0 = empty. */
  energy: number;
  /** True once energy has run out, until it has partly refilled. */
  exhausted: boolean;
  /** True on any step the player is sprinting. */
  sprinting: boolean;
  /** Set by the team's plan: this player should sprint on their attacking run. */
  sprintRun: boolean;
  /** Seconds left of the kicking animation. */
  kickTimer: number;
  /** How many cycles of the running animation they have run: a step with each leg is one. */
  stride: number;
  /** The committed move this player is in the middle of, and how long it has lasted. */
  action:
    | 'none'
    | 'standingTackle'
    | 'slideTackle'
    | 'dive'
    | 'jump'
    | 'header'
    /** Skill moves and celebrations: see skill.ts. */
    | 'spin'
    | 'stepOver'
    | 'jumpForJoy'
    | 'kneeSlide';
  actionTime: number;
  /** How high the shot a keeper is diving for will arrive, in metres. */
  diveHeight: number;
  /** Seconds until this player can try another skill move. */
  skillCooldown: number;
  /** Seconds left during which the player can't move or touch the ball (just been tackled). */
  stunTimer: number;
  /** Their top speed is multiplied by this: below 1 while the player on the ball is holding them off (see shield.ts). */
  heldBack: number;
}

export interface Ball {
  pos: Vec3;
  vel: Vec3;
  /** The player who has the ball, or null while it is loose. */
  owner: Player | null;
  /** Seconds the current owner has had the ball. */
  ownedFor: number;
  /** Seconds the current owner has been standing still, or nearly, with it. */
  heldStillFor: number;
  lastKicker: Player | null;
  /**
   * The last player to have the ball under control or kick it on purpose.
   * Unlike lastKicker, a deflection or a keeper's parry doesn't change it,
   * so this is who gets the credit for a goal.
   */
  lastStriker: Player | null;
  /** Curl: how fast the ball's direction is turning, in radians per second (0 = straight). */
  spin: number;
  /** Hit with backspin: on its next bounce the ball checks, keeping little of its forward speed (see through.ts). */
  backspin: boolean;
  /** Seconds during which `lastKicker` cannot gather the ball again. */
  pickupLock: number;
  /** The player a through-ball was played for, until somebody has the ball again (see through.ts). */
  runOnto: Player | null;
  /** Seconds since the ball was last in anybody's possession. */
  looseFor: number;
  /** True while the ball is a shot on its way, so team-mates leave it alone. */
  isShot: boolean;
  /** Set when the ball is played, so offside positions can be noted that step. */
  justKicked: boolean;
  /** The kind of restart the ball was last played from, until the next player touches it. */
  fromRestart: RestartKind | null;
}

/** The kick being wound up while a kick button is held. */
export interface Charge {
  kind: KickKind | null;
  /** Seconds the button has been held. */
  time: number;
  /** A new charge can only start after all kick buttons have been let go. */
  armed: boolean;
}

/** One goal, for the list of scorers. */
export interface Goal {
  /** The team it counted for. */
  team: TeamId;
  scorer: string;
  /** Minute of a 90-minute match it corresponds to. */
  minute: number;
  ownGoal: boolean;
}

export interface TeamState {
  /** Which club this side is: its squad's id. */
  club: string;
  formationName: FormationName;
  /** Substitutes who can still come on. */
  bench: SquadPlayer[];
  /** Players who have been taken off. They can't return. */
  subbedOff: SquadPlayer[];
  /** Substitutions still allowed. */
  subsLeft: number;
  name: string;
  /** Three-letter name for the scoreboard. */
  short: string;
  formation: Slot[];
  style: Style;
  skill: Skill;
  /** True while the team has the ball, or was the last to kick it. */
  hasBall: boolean;
  /** Seconds since the team last lost the ball. */
  sinceLostBall: number;
  /** Seconds until any of the team's computer-controlled players may try another tackle. */
  tackleCooldown: number;
  /** How far up the pitch its players can go and stay onside (from own goal line). */
  offsideLine: number;
}

/** A stoppage: first decided, then (once `taker` is set) waiting to be taken. */
/**
 * A freeze-frame of the moment a ball was played, kept in case it turns out
 * to be offside. If it does, everyone is put back where they were and the
 * renderer draws the lines, the way a TV replay does.
 */
export interface OffsideReview {
  /** Where each player stood and faced, in the same order as world.players. */
  players: { x: number; y: number; facing: number }[];
  ball: Vec3;
  /** The team that was attacking. */
  team: TeamId;
  /** Pitch x of the offside line: the second-last defender, the ball or halfway. */
  lineX: number;
  /** The player penalised, once there is one. */
  offender: Player | null;
}

export interface Restart {
  kind: RestartKind;
  /** The team awarded it. */
  team: TeamId;
  spot: Vec2;
  taker: Player | null;
  /** Seconds the taker has been standing over the ball. */
  waited: number;
}

export interface World {
  /** Seconds of simulated time since the game started. */
  time: number;
  players: Player[];
  teams: Record<TeamId, TeamState>;
  /** Who takes the next kick-off. */
  kickOffTeam: TeamId;
  ball: Ball;
  /** The player the keyboard is driving. */
  controlled: Player;
  /** The opponent on the ball the last time the game chose your player for you (see autoSwitch in actions.ts). */
  autoSwitchedFor: Player | null;
  charge: Charge;
  /** When the tackle key was last pressed (in `time`), so a slide's second key can arrive a moment later. */
  tacklePressedAt: number;
  /** The team-mate a pass would lock on to right now, if any. */
  passTarget: Player | null;
  score: Record<TeamId, number>;
  /** Every goal so far, in the order they were scored. */
  goals: Goal[];
  /** Players in an offside position when the ball was last played. */
  offsideSuspects: Set<Player>;
  /** A suspect who has just touched the ball, waiting to be penalised. */
  pendingOffside: Player | null;
  /** The freeze-frame taken when the ball was last played with someone in an offside position. */
  passSnapshot: OffsideReview;
  /** Set while an offside replay is on screen: it is `passSnapshot`, with the offender filled in. */
  review: OffsideReview | null;
  restart: Restart | null;
  /** Shown across the screen while play is stopped. */
  message: string;
  phase: 'play' | 'goal' | 'replay' | 'deadBall' | 'restart' | 'halfTime' | 'fullTime';
  /** The last few seconds of play, kept for the goal replay. */
  recorder: Recorder;
  /** Which half is being played, and how many seconds of it have gone. */
  half: 1 | 2;
  clock: number;
  /** Seconds left in the current phase, when the phase is timed. */
  phaseTimer: number;
}

export function otherTeam(team: TeamId): TeamId {
  return team === 'home' ? 'away' : 'home';
}

/** +1 if the team attacks towards +x, -1 if towards -x. */
export function attackDirection(team: TeamId): 1 | -1 {
  return team === 'home' ? 1 : -1;
}

/** The team the person at the keyboard plays as. */
export const USER_TEAM: TeamId = 'home';

/** Players the keyboard can drive. Everyone else is computer-controlled. */
export function isUserTeam(player: Player): boolean {
  return player.team === USER_TEAM;
}

/** Is this spot inside the penalty area that `team` defends? */
export function inOwnPenaltyArea(team: TeamId, x: number, y: number): boolean {
  const ownGoalLine = -attackDirection(team) * HALF_LENGTH;
  return (
    Math.abs(x - ownGoalLine) <= PITCH.penaltyAreaDepth &&
    Math.abs(y) <= PITCH.penaltyAreaWidth / 2
  );
}

/**
 * Does a keeper have the ball in their hands, where nobody can tackle it?
 * In their own box they always do, from the moment they get it.
 */
export function isHoldingInHands(ball: Ball): boolean {
  const keeper = ball.owner;
  return keeper !== null && keeper.role === 'keeper' && inOwnPenaltyArea(keeper.team, keeper.pos.x, keeper.pos.y);
}
