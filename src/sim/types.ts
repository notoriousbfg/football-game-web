import type { Appearance, Attributes } from './attributes';
import { HALF_LENGTH, KEEPER, PITCH, type SKILLS } from '../config';
import type { Slot } from './formations';
import type { Style } from './tactics';
import type { Vec2, Vec3 } from '../core/math';

export type TeamId = 'home' | 'away';
export const TEAM_IDS: readonly TeamId[] = ['home', 'away'];
export type Role = 'outfield' | 'keeper';
export type KickKind = 'pass' | 'lob' | 'shoot';
export type RestartKind = 'kickOff' | 'throwIn' | 'goalKick' | 'corner' | 'freeKick';

/** What a computer-controlled outfield player is currently trying to do (see ai.ts). */
export type Job = 'shape' | 'run' | 'recover' | 'chase' | 'press';

/** The attacking run a player is on, if any (see attack.ts). */
export type AttackMove = 'none' | 'overlap' | 'short' | 'decoy' | 'cross' | 'edge';

export type Skill = (typeof SKILLS)[keyof typeof SKILLS];

export interface Player {
  id: number;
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
  /** Total distance run, used to drive the run animation. */
  distanceRun: number;
  /** The committed move this player is in the middle of, and how long it has lasted. */
  action: 'none' | 'standingTackle' | 'slideTackle' | 'dive' | 'jump';
  actionTime: number;
  /** Seconds left during which the player can't move or touch the ball (just been tackled). */
  stunTimer: number;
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
  /** Curl: how fast the ball's direction is turning, in radians per second (0 = straight). */
  spin: number;
  /** Seconds during which `lastKicker` cannot gather the ball again. */
  pickupLock: number;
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

export interface TeamState {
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
  charge: Charge;
  /** The team-mate a pass would lock on to right now, if any. */
  passTarget: Player | null;
  score: Record<TeamId, number>;
  /** Players in an offside position when the ball was last played. */
  offsideSuspects: Set<Player>;
  /** A suspect who has just touched the ball, waiting to be penalised. */
  pendingOffside: Player | null;
  /** Seconds left in which a called header will be played (see header.ts). */
  header: number;
  restart: Restart | null;
  /** Shown across the screen while play is stopped. */
  message: string;
  phase: 'play' | 'goal' | 'deadBall' | 'restart' | 'halfTime' | 'fullTime';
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

/** Players the keyboard can drive. Everyone else is computer-controlled. */
export function isUserTeam(player: Player): boolean {
  return player.team === 'home';
}

/** Is this spot inside the penalty area that `team` defends? */
export function inOwnPenaltyArea(team: TeamId, x: number, y: number): boolean {
  const ownGoalLine = -attackDirection(team) * HALF_LENGTH;
  return (
    Math.abs(x - ownGoalLine) <= PITCH.penaltyAreaDepth &&
    Math.abs(y) <= PITCH.penaltyAreaWidth / 2
  );
}

/** Has the keeper had the ball long enough, in the right place, to have it in their hands? */
export function isHoldingInHands(ball: Ball): boolean {
  const keeper = ball.owner;
  return (
    keeper !== null &&
    keeper.role === 'keeper' &&
    ball.ownedFor >= KEEPER.pickUpDelay &&
    inOwnPenaltyArea(keeper.team, keeper.pos.x, keeper.pos.y)
  );
}
