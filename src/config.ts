/**
 * Every tunable number in the game lives here.
 *
 * The simulation works in real-world units: metres, seconds, radians.
 * The pitch origin is the centre spot. +x runs towards the goal the home
 * team attacks, +y runs towards the far touchline, +z is up.
 */

const degrees = (value: number) => (value * Math.PI) / 180;

export const PITCH = {
  length: 105,
  width: 68,
  /** Grass between the lines and the advertising boards. The ball stays inside this. */
  runoff: 5,
  penaltyAreaDepth: 16.5,
  penaltyAreaWidth: 40.32,
  goalAreaDepth: 5.5,
  goalAreaWidth: 18.32,
  penaltySpotDistance: 11,
  centreCircleRadius: 9.15,
  cornerArcRadius: 1,
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2,
} as const;

export const HALF_LENGTH = PITCH.length / 2;
export const HALF_WIDTH = PITCH.width / 2;

export const VIEW = {
  /**
   * A broadcast-style camera: it sits beyond the near touchline, looks straight
   * across the pitch and down at `tilt`, and slides sideways to follow play.
   */
  tilt: degrees(35),
  /**
   * Metres from the camera to the spot it is looking at. Further away means
   * less perspective (far players shrink less), like a longer TV lens.
   */
  distance: 150,
  /** Zoom at the centre of the screen, in game pixels. Lower = more pitch on screen. */
  pixelsPerMetre: 22,
  /** The game is drawn roughly this many pixels tall, then scaled up to fill the window. */
  targetHeight: 1080,
  /**
   * With the ball by a touchline, the picture reaches this many metres past
   * the boards: enough on the far side to take in the stand and its roof.
   */
  showBeyondFarSide: 15,
  showBeyondNearSide: 6,
  /** How quickly the camera catches up with the ball (higher = tighter). */
  cameraStiffness: 3.5,
  /** The camera looks this many seconds ahead of the ball along its velocity. */
  cameraLead: 0.35,
} as const;

/**
 * The 3D picture's main camera (render3d/matchCamera.ts): high in the stand
 * behind the near touchline, like the main camera of a TV broadcast.
 */
export const VIEW_3D = {
  /** How high up it is, and how far back from the near touchline, in metres. */
  height: 27,
  behindTouchline: 36,
  /** How much it sees from top to bottom. Smaller is more zoomed in. */
  fieldOfView: degrees(20),
  /**
   * How it follows play up and down the pitch. At 1 it slides along level
   * with the ball and always looks straight across; at 0 it stays at the
   * halfway line and turns to look.
   */
  slide: 0.93,
  /** How much it tilts to follow the ball across the pitch: 1 keeps the ball dead centre. */
  followAcross: 0.75,
  /** It stops following this far short of each goal line, so the picture isn't half stand. */
  stopShortOfGoalLine: 14,
  /** How quickly it catches up with the ball, and how many seconds ahead of the ball it looks. */
  stiffness: 3.5,
  lead: 0.35,
  /** After a goal it zooms in on the scorer: the field of view is multiplied by this. */
  celebrationZoom: 0.5,
} as const;

/** The bird's-eye view in the corner of the screen. Sizes in game pixels. */
export const MINIMAP = {
  pixelsPerMetre: 2.25,
  /** Gap between the map and the right edge of the screen, */
  margin: 16,
  /** and the bottom edge. */
  marginBottom: 16,
  /** 0 = invisible, 1 = solid. */
  opacity: 0.6,
} as const;

/** Sprinting: a burst of extra speed that uses up a player's energy. */
export const SPRINT = {
  /**
   * Top speed while sprinting, in metres per second, for a typical player.
   * How much quicker or slower than this a player is depends on their speed
   * (see ATTRIBUTE_EFFECTS.sprintSpeed).
   */
  speed: 10.2,
  /**
   * Above normal running pace a player has momentum: they gain speed, turn
   * and slow down at only this share of the usual rate. Sprinting is for
   * covering ground, not for tight spaces.
   */
  agility: 0.4,
  /**
   * Share of sprint speed kept with the ball at their feet (a good dribbler
   * keeps nearly all of this, a poor one much less: see
   * ATTRIBUTE_EFFECTS.dribbleSpeed),
   */
  withBall: 1,
  /** and they turn this much less sharply while sprinting with it. */
  dribbleAgility: 0.6,
  /** Seconds for an empty bar to refill (for an average player; see ATTRIBUTE_EFFECTS). */
  recoveryTime: 9,
  /** Once empty, the bar must refill this far before sprinting works again. */
  restartLevel: 0.2,

  /** At most this many computer-controlled players per team sprint on an attacking run at once. */
  maxRunners: 2,
  /** They only set off with at least this much energy, */
  runMinEnergy: 0.5,
  /** and only if the run is at least this long, in metres. */
  runMinDistance: 6,
} as const;

export const PLAYER = {
  /** Players are nudged apart if they get closer than this. */
  personalSpace: 0.8,
  runSpeed: 7.2,
  dribbleSpeed: 6.4,
  /** How hard a player can change velocity (m/s²). Lower = more momentum, wider turns. */
  acceleration: 26,
  /** Deceleration when no direction is held. */
  braking: 20,
  /** Radians per second the body can rotate. */
  turnRate: 11,
  /**
   * Strides lengthen with speed. One cycle of the running animation (a step
   * with each leg) covers `shortCycle` metres at `shortCycleSpeed` or slower,
   * and `longCycle` metres at `longCycleSpeed` or faster.
   */
  shortCycle: 1.4,
  shortCycleSpeed: 2,
  longCycle: 3.6,
  longCycleSpeed: 10,
  /** Slower than this is drawn as a jog, not a run. A sprint is drawn as one. */
  jogBelow: 4.6,
  /** Solid part of a player that the ball bounces off. */
  bodyRadius: 0.45,
  bodyHeight: 1.8,
  kickAnimationTime: 0.25,
} as const;

export const KEEPER = {
  /** Shuffling along the line to stay level with the ball. */
  speed: 3.2,
  /** Coming out to collect a loose ball. */
  chaseSpeed: 5.5,
  /** Keepers react to a ball that will reach their line within this many seconds. */
  reactionWindow: 2,
  /**
   * How well keepers read a curling shot: 0 = they go where it looks to be
   * heading as it leaves the boot, 1 = they know exactly where it will bend to.
   */
  curveRead: 0.8,
  /** A loose ball in the box slower than this is one the keeper comes out for. */
  chaseBallSpeed: 9,
  /**
   * Sweeping up: the keeper also leaves the box for a loose ball within this
   * many metres of their goal line,
   */
  sweepRange: 34,
  /** as long as they would get there this many seconds before any opponent. */
  sweepMargin: 0.7,
  /** How fast they run when they do. */
  sweepSpeed: 6.8,
  /** Outside the box they can't pick it up, so they kick it away after this many seconds. */
  sweepKickDelay: 0.35,
  /** Keepers reach a wider, taller area than outfield players. */
  reach: 0.7,
  reachHeight: 2.4,
  /**
   * Holding a shot. Anything up to `catchSpeed` is always caught. Faster
   * than that it can spill: the chance of holding it falls to
   * `holdAtFullPace` for the hardest shot there is, and a keeper at full
   * stretch in a dive only holds `holdWhenDiving` of what they otherwise would.
   */
  catchSpeed: 20,
  holdAtFullPace: 0.6,
  holdWhenDiving: 0.7,
  /**
   * A shot they can't hold comes off them. It keeps a share of its speed
   * somewhere between the two `parryKeeps` figures (but never less than
   * `parrySpeed`), and goes out from goal turned towards whichever side of
   * the keeper it struck: by up to `parrySideways` for one that hit a
   * fingertip, plus up to `parrySpread` of luck either way. So a shot
   * straight at them drops in front of goal, and one they only just reach
   * is pushed wide, or round the post for a corner.
   */
  parrySpeed: 5,
  parryKeeps: [0.25, 0.5],
  parrySideways: degrees(70),
  parrySpread: degrees(30),
  /** It pops up off their gloves at anything up to this speed. */
  parryLift: 5,
  /** A keeper dives if a shot is this many seconds away and too wide to reach on foot. */
  diveTime: 0.5,
  /** Sideways speed at the start of a dive, and how quickly it slows. */
  diveSpeed: 7.5,
  /**
   * A dive goes for the ball at the height it will arrive. Below
   * `lowDiveBelow` the keeper goes down along the grass. Above it they
   * spring up at full stretch, which reaches `stretchReach` with their feet
   * still on the ground; for anything higher they leave it, by up to
   * `maxDiveLift`. They are back down after `diveAirTime` seconds.
   */
  lowDiveBelow: 0.8,
  stretchReach: 1.7,
  maxDiveLift: 0.7,
  diveAirTime: 0.9,
  diveFriction: 6,
  /** Reach while at full stretch, for the first `diveWindow` seconds of the dive. */
  diveReach: 1.3,
  diveWindow: 0.7,
  /** Total time from take-off to being back on their feet. */
  diveDuration: 1.3,
  /** How far off their line they stand. */
  lineOffset: 1,
  /** Seconds a computer-controlled keeper holds the ball before releasing it. */
  holdTime: 2.5,
  /** Where the ball sits when held in the hands. */
  holdHeight: 1.1,
  holdDistance: 0.35,
  /** A keeper only plays it short to a team-mate with no opponent within this distance. */
  shortPassSpace: 12,
  /** Otherwise they kick long, to a team-mate between these distances away. */
  longKickMin: 25,
  longKickMax: 55,

  /** How high a jump lifts the keeper's reach, and how long they are in the air. */
  jumpHeight: 0.9,
  jumpDuration: 0.6,
  /** They jump for a ball that will be overhead and above standing reach this many seconds from now. */
  jumpLookAhead: 0.3,
  /** They come off their line for a high ball that will drop within this many seconds, */
  highBallWindow: 2,
  /** aiming to meet it at this height. */
  catchHeight: 2.8,
} as const;

export const BALL = {
  /** A curling ball stops bending once it is rolling slower than this. */
  spinStopSpeed: 6,
  gravity: 13,
  /** Constant deceleration while rolling on grass (m/s²). */
  rollingFriction: 3.5,
  /** Share of vertical speed kept on each bounce. */
  bounciness: 0.55,
  /** Share of horizontal speed kept on each bounce. */
  bounceGrip: 0.75,
  /** Below this vertical speed the ball stops bouncing and rolls. */
  minBounceSpeed: 1.2,
  /** Share of speed kept when hitting a player or an advertising board. */
  deflection: 0.45,
  /** A player gathers a loose ball inside this radius and below this height. */
  controlRadius: 1,
  controlHeight: 1.2,
  /**
   * For this long after a kick, an opponent can only stop the ball with their
   * body: it has to actually hit them. Standing next to the passer is not
   * enough to take a pass off their toe.
   */
  releaseTime: 0.3,
  /** A shot travelling faster than this can't be brought under control by an outfield player: it hits them and bounces off, or goes past. */
  tooHotToControl: 16,
  /** How far in front of the feet the ball sits while dribbling. */
  carryDistance: 0.75,
  /** How tightly the ball follows the feet while dribbling. */
  carryStiffness: 18,
  /** After a kick, the kicker cannot re-gather the ball for this long. */
  pickupLockTime: 0.35,
} as const;

export const KICK = {
  /** Holding a kick button this long gives full power. */
  fullChargeTime: 0.9,

  /**
   * Assistance: a kick only locks on to a team-mate within this angle of
   * where you are aiming. Outside it the ball goes exactly where you aimed.
   */
  assistCone: degrees(30),
  /** How strongly being off-line counts against a candidate, relative to distance. */
  assistAnglePenalty: 2.5,
  minPassDistance: 3,

  /** Ground pass speed for a tap and for a full charge. */
  minPassSpeed: 9,
  maxPassSpeed: 27,
  /** Speed the ball should still have when an assisted ground pass arrives. */
  passArrivalSpeed: 5,
  /** An under-hit pass is topped up to reach its target if it is short by no more than this factor. */
  passAssist: 1.35,

  lobAngle: degrees(40),
  /** A cross is hung up higher than other lobs, which gives time to get under it and jump. */
  crossAngle: degrees(52),
  /** Where a lob lands for a tap and for a full charge. */
  minLobDistance: 14,
  maxLobDistance: 60,
  /** A lob locks on to a team-mate whose distance is within this share of the charged distance. */
  lobTolerance: 0.35,
  /** Lobs are aimed to land slightly short and bounce on to the target. */
  lobShortfall: 0.93,

  minShotSpeed: 15,
  maxShotSpeed: 31,
  /** Passes are aimed this far ahead of a moving team-mate (1 = exactly where they will be). */
  leadFactor: 0.8,
  /** Rough ground speed of a lob, used to judge how far to lead it. */
  lobCruiseSpeed: 15,
  /** Within this distance of the opposition goal line, a lob is a cross into the box. */
  crossZone: 26,
  /** A cross is never aimed closer to the goal line than this, however far ahead a runner is led. */
  crossFromGoalLine: 6,
  /** With nobody to aim at, a cross drops no further across than this far beyond the middle of the goal. */
  crossFarPost: 9,
  /** A cross reaches its target at this height, ready to be headed. */
  crossArrivalHeight: 2.2,

  /**
   * Upward speed as a share of shot speed, for a shot that isn't aimed at
   * the goal. More power lifts the ball a little more.
   */
  minShotLoft: 0.05,
  maxShotLoft: 0.15,
  /**
   * A shot at goal is lifted so that it crosses the goal line at a chosen
   * height: this high for a tap and this high at full power (the bar is at
   * 2.44). So a gentle shot is rolled in and a hard one flies for the top
   * of the net, from any distance. The kicker's accuracy decides how near
   * to that height it really goes (see DICE.shotLift).
   */
  shotHeight: [0.2, 1.9],
  /** A shot never leaves the foot more steeply than this (upward speed as a share of forward speed). From too far out a weak shot drops short instead. */
  maxShotLift: 0.4,
  /** Shots home in on the goal only if you are aiming within this angle of it. */
  shotAssistCone: degrees(70),
  /** Up/down while shooting aims this far either side of the goal's centre. */
  shotCornerOffset: 3.1,
  /**
   * With neither held, the player picks the side away from the keeper for
   * themselves. How near the corner they dare aim depends on their shooting
   * accuracy at that moment (so less when tired): this share of the corner
   * offset at accuracy 0, rising to three quarters of it at 100. Picking the
   * corner yourself with up/down always aims for the full offset.
   */
  shotPlacement: [0.2, 0.75],
} as const;

/**
 * Holding off: a player on the ball uses their body and an arm to keep an
 * opponent at bay (see sim/shield.ts). The opponent can't get past them at
 * full speed. Both teams' players do it, by the same rules.
 */
export const SHIELD = {
  /** An opponent this close to the player on the ball can be held off, in metres, */
  reach: 1.5,
  /** unless they are in front of them, within this angle of the way the player faces. */
  frontArc: degrees(55),
  /**
   * How much it slows the opponent: their top speed is multiplied by
   * something between 1 (not at all) and `slowest`. Where in between
   * depends on the two players' `physical` attributes: evenly matched is
   * halfway, and `fullEdge` times as strong gets the full effect.
   */
  slowest: 0.78,
  fullEdge: 1.4,
} as const;

/** Through-balls: chips into the space ahead of a team-mate (see sim/through.ts). */
export const THROUGH = {
  /** Pass and lob pressed within this many seconds of each other count as pressed together. */
  chordWindow: 0.1,
  /** How far beyond the receiver the ball is meant to land, for a tap and for a full charge. */
  minAhead: 5,
  maxAhead: 24,
  /** It is never aimed closer than this to the edge of the pitch. */
  edgeMargin: 3,
  /** How steeply it is chipped: steeper hangs in the air longer, which gives defenders time to get under it. */
  loft: degrees(40),
  /**
   * Hit with backspin, it checks when it lands, keeping only this share of
   * its forward speed on the first bounce (an ordinary lob keeps
   * BALL.bounceGrip), so it sits up in the space instead of running on to
   * the defenders or the keeper.
   */
  landingGrip: 0.25,
  /**
   * The defending team is caught on its heels: for this many seconds after
   * a through-ball is played, none of them sets off after it. Raise it to
   * make through-balls easier for both sides.
   */
  caughtOut: 0.5,
  /**
   * The landing spot is moved to where the receiver should get there first
   * (see bestAhead in sim/through.ts): one they would have to themselves for
   * at least this many seconds, as near as possible to the distance asked for.
   */
  safeMargin: 0.3,
  /** It follows the receiver's run if that run gains at least this much ground; otherwise it goes straight up the pitch. */
  runMinGain: 2,
  /**
   * The computer: a player on the ball spots a team-mate's run in behind
   * about this many times a second at 100 vision (less with less),
   */
  spotsPerSecond: 2,
  /** plays it no further than this, */
  maxRange: 32,
  /** and means to put it this far ahead of the runner, and never beyond the end of the run. */
  computerAhead: 14,
} as const;

/**
 * The skill key: skill moves with the ball, and celebrations after a goal.
 * See sim/skill.ts.
 */
export const SKILL = {
  /** A defender within this many metres of the ball has to be beaten, by a dice contest. */
  range: 2.5,
  /** How long a move takes, and how long before the same player can try another. */
  duration: 0.45,
  rest: 1.2,
  /** Aiming further than this from the way you are facing makes it a spin; otherwise it is a step-over. */
  spinAbove: degrees(60),
  /** A beaten defender is left standing for this long. */
  wrongFooted: 0.6,
  /**
   * A move that fails: the ball runs away at `lostSpeed`, up to
   * `lostSpread` either side of straight ahead, and the dribbler can't
   * gather it again for `lostLock` seconds.
   */
  lostSpeed: 7,
  lostSpread: degrees(40),
  lostLock: 0.45,
  /** A computer-controlled player with a defender in range tries a step-over this many times a second, on average. */
  computerTriesPerSecond: 0.4,
  /** How a step-over is drawn: this many sways from side to side, each this far round. */
  stepOvers: 2,
  stepOverSway: degrees(50),
  /** Celebrations: a jump for joy, and a knee slide. */
  jumpHeight: 0.7,
  jumpDuration: 0.6,
  kneeSlideSpeed: 8,
  kneeSlideDuration: 1.3,
  kneeSlideFriction: 5,
} as const;

/**
 * Contact: the ball coming off things instead of sticking to them. This is
 * what makes play scrappy: rebounds off the woodwork, first touches that
 * get away, shots that hit someone on the way through, and kicks that
 * aren't struck cleanly. Turn the numbers down for a tidier game.
 */
export const CONTACT = {
  /**
   * The woodwork. A ball crossing the goal line within this many metres of
   * the middle of a post or the bar hits it (real posts are about 0.06
   * thick and the ball 0.11 across, so this is a little generous), and
   * keeps this share of its speed into the frame as it comes off.
   */
  woodworkRadius: 0.2,
  woodworkBounce: 0.55,

  /**
   * First touch. A player bringing a loose ball under control rolls a die
   * weighted by their dribbling. The ball gets away from them if it is
   * arriving (relative to how they are moving) faster than the speed
   * listed for their roll, worst roll first. Normal passes arrive well
   * under the first figure, so it takes a fizzed pass or a poor roll.
   */
  controlSpeed: [19, 23, 27, 31, 36, 42],
  /** Cutting out an opponent's pass is harder: those speeds are multiplied by this. */
  interceptHarder: 0.9,
  /**
   * A touch that gets away keeps a share of the ball's speed between these
   * two figures. A team-mate's pass is pushed out in front of the player,
   * up to `touchSpread` either side; an opponent's pass carries on,
   * deflected by up to `deflectSpread`. It can pop up at up to `touchLift`,
   * and the player can't gather it again for `touchLock` seconds.
   */
  touchKeeps: [0.3, 0.55],
  touchSpread: degrees(45),
  deflectSpread: degrees(70),
  touchLift: 2.5,
  touchLock: 0.3,

  /**
   * Mis-hits. When a kick's die comes up with its worst face (one time in
   * six for an average player, one in twenty for the best), this is the
   * chance that it isn't just inaccurate but mis-hit altogether: scuffed,
   * sliced or topped. A mis-hit has a share of its intended pace between
   * the two `mishitPace` figures and goes up to `mishitSwerve` off line.
   */
  mishitChance: 0.3,
  mishitPace: [0.35, 0.7],
  mishitSwerve: degrees(28),
} as const;

export const TACKLE = {
  /**
   * A player on the ball has their body between it and anyone behind them:
   * further round than `behindArc` from the way they are facing. A standing
   * tackle from there is an even contest of tackling against dribbling.
   */
  behindArc: degrees(135),
  /**
   * From the front or side the tackler has the edge: their tackling counts
   * for this much more.
   */
  fromFront: 1.45,
  /**
   * Keeping the ball under a standing tackle from the front or side is
   * hard: only this share of the dribbler's dribbling counts against it.
   */
  facingDribbling: 0.4,
  /**
   * So is a player sprinting with it, who has less control of it: this
   * share of their dribbling counts.
   */
  sprintingDribbling: 0.6,
  /**
   * A player standing still on the ball (see AI.dawdleTime) is easier to rob:
   * only this share of their dribbling counts in the dice contest.
   */
  standingStillDribbling: 0.3,
  /**
   * A player who has only just got the ball can't be tackled for this long:
   * time for one touch. Kept shorter than `standingWindow`, so a tackle made
   * the moment they receive it still connects once the touch is over.
   */
  firstTouchGrace: 0.2,
  /** A tackler who loses the dice roll is left flat-footed for this long. */
  missStun: 0.2,
  /**
   * A standing tackle is a lunge at the ball: the tackler goes for it flat
   * out by themselves, and wins it if it comes this close during the first
   * `standingWindow` seconds.
   */
  standingReach: 2.5,
  standingWindow: 0.5,
  /** Total time a standing tackle takes, including the recovery after a miss. */
  standingDuration: 0.55,
  /**
   * Pressing lob this soon after shoot still counts as pressing both together, for a slide.
   * A standing tackle can't reach the ball until this long after it starts, for the same reason.
   */
  chordWindow: 0.12,

  /** Speed at the start of a slide. Friction then slows it to a stop. */
  slideSpeed: 9.5,
  slideFriction: 9,
  /** The slide knocks the ball away if it gets this close during the first `slideWindow` seconds. */
  slideReach: 1.1,
  slideWindow: 0.6,
  /** Total time on the floor before the player is back in control. */
  slideDuration: 1,
  /** Speed the ball is knocked away at, in the direction of the slide. */
  slideKnockSpeed: 8,

  /** Balls above this height can't be tackled. */
  maxBallHeight: 0.6,
  /** A player who has just been tackled can't move or touch the ball for this long. */
  stunTime: 0.6,
} as const;

export const RESTART = {
  /** Half the width of the ball: it is out once the whole of it has crossed the line. */
  ballRadius: 0.11,
  /** Seconds the game pauses on a decision before the restart is set up. */
  deadBallTime: 1.2,
  /** An offside is shown as a freeze-frame replay with the lines drawn, for this long instead. */
  offsideReviewTime: 4,
  /** Seconds a restart must wait before the user can take it. */
  minWait: 0.5,
  /** Seconds a computer-controlled player waits before taking one. */
  computerDelay: 1.6,
  /** Opponents are moved back this far from the ball. */
  clearDistance: 9.15,
  /** Goal kicks are taken this far either side of the middle of the six-yard line. */
  goalKickOffset: 4,
  /** A throw is held this high, and is much weaker than a kick. */
  throwHeight: 1.9,
  throwPower: 0.35,
  /**
   * A corner must be played into the pitch: the taker can aim up to this far
   * either side of the diagonal that points in from the corner flag.
   */
  cornerAimArc: degrees(38),
} as const;

export const OFFSIDE = {
  /** A player must be this far beyond the line to be given offside. */
  tolerance: 0.3,
  /** Computer-controlled attackers try to stay this far onside. */
  safetyMargin: 1,
  /**
   * Whether a player can be offside straight from a goal kick. In the real
   * laws they can't; here they can, so a keeper can't simply launch it to a
   * forward waiting behind the defence.
   */
  fromGoalKicks: true,
} as const;

export const HEADER = {
  /**
   * A header is a jump you have to time. The ball can be headed while it is
   * above `minHeight` and no higher than the player's head, which is
   * `standingReach` plus however far off the ground they are at that moment,
   */
  minHeight: 1.2,
  standingReach: 1.85,
  /** and within this distance of them. */
  reach: 1.4,
  /** How high the jump goes at its top, and how long it lasts. */
  jumpHeight: 0.7,
  jumpDuration: 0.75,
  /** Within this distance of goal, a header aimed at goal is a headed shot. */
  shotRange: 20,
  shotSpeed: 17,
  /** Upward speed of a headed shot (negative = headed downwards). */
  shotLift: -1,
  maxPassSpeed: 15,
  passLift: 1.5,
  /** Speed when there is nobody to aim at. */
  looseSpeed: 12,
} as const;

/** Runs made off the ball when attacking (see sim/attack.ts). Distances in metres. */
export const ATTACK = {
  /** The ball counts as "wide" this far from the middle of the pitch... */
  wideChannel: 14,
  /** ...and as in the final third this far up the pitch from the team's own goal. */
  finalThird: 70,

  /** A full-back overlaps once the ball is this far up the pitch, */
  overlapFrom: 35,
  /** running this far beyond the ball, */
  overlapLead: 14,
  /** this close to the touchline. */
  touchlineGap: 3,

  /** A midfielder coming short stands this far behind the ball and this far to one side. */
  shortDepth: 5,
  shortWidth: 9,

  /** Forwards switch between holding position and making a run every `runPeriod` seconds. */
  runPeriod: 4,
  /** Offsets each player's timing so they don't all run together. */
  runStagger: 1.7,
  /** How far from the middle a striker's channel run and a winger's run inside end up. */
  channel: 13,
  insideChannel: 9,

  /** Where forwards go for a cross, as distances from the middle of the goal. */
  nearPost: 2.5,
  farPost: 6.5,

  /** Midfielders waiting for a shot stand this far outside the box, this far either side of centre. */
  edgeOfBoxGap: 3,
  edgeOfBoxWidth: 7,
} as const;

export const MARKING = {
  /** They stand this far from the attacker, on the line between them and the goal. */
  goalSide: 1.5,
  /**
   * They aim for where the attacker will be this many seconds from now. For
   * an attacker making a run that is further along the run, so the marker
   * sets off with them instead of trailing behind.
   */
  lookAhead: 0.4,
  /** A marker this far from where they should be sprints to make it up. */
  sprintWhenAdrift: 4,
  /** Midfielders only pick up attackers who are within this distance of the goal they are defending. */
  midfieldersMarkWithin: 45,
  /**
   * An attacker this close to the goal, or making a run in behind from
   * anywhere, must not be left free: midfielders and wingers track back for
   * them too, and everyone looks `dangerReach` times further than their
   * usual marking radius, from wherever they are standing.
   */
  dangerWithin: 30,
  dangerReach: 1.6,
} as const;

/** Fixed numbers the computer-controlled players use, whatever their skill. */
export const AI = {
  /** Share of full speed used when just holding position in the team's shape. */
  jogEffort: 0.85,
  /**
   * Tracking back: when the other team has the ball, anyone it has got this
   * many metres behind runs back to their place flat out instead of jogging,
   */
  recoverWhenBeatenBy: 3,
  /** and sprints if they have this far to go (and the energy for it). */
  recoverSprintDistance: 10,
  /**
   * Closing down the player on the ball is done at a run. They only sprint
   * (energy allowing) to catch someone who is getting away: moving away from
   * them at `pressSprintWhenFleeing` metres a second or more, and at least
   * this far ahead,
   */
  pressSprintWhenFleeing: 3,
  pressSprintDistance: 3,
  /** and ease off again once this close, so as to arrive under control. */
  pressSprintUntil: 1.5,
  /**
   * They head for where the player on the ball will be this many seconds
   * from now, to cut them off. It also commits them: a sharp change of
   * direction leaves them going the wrong way.
   */
  pressLead: 0.3,
  /**
   * Standing on the ball invites a challenge: once its owner has moved slower
   * than `dawdleSpeed` for `dawdleTime` seconds, the other team sends someone
   * to close them down wherever they are, even if its style is to sit back.
   */
  dawdleSpeed: 2,
  dawdleTime: 1.2,
  /** Against someone standing on the ball they always go for the tackle, and wait this share of the usual time between tries. */
  dawdleTackleCooldown: 0.5,
  /** A throw-in or free kick goes to a team-mate at least this far away, */
  minSetPieceDistance: 4,
  /** with at least this much room around them, in metres. */
  setPieceSpace: 3,
  /**
   * At a throw-in the nearest team-mate comes short to offer an easy ball:
   * this far infield of the thrower, and this far back towards their own goal.
   * Opponents have to stand further off than that, so they are always free.
   */
  throwInSupport: { infield: 6, back: 2 },
  /** The thrower waits up to this many extra seconds for them to arrive (within `shortThrow` metres). */
  throwInPatience: 2.5,
  shortThrow: 10,
  /** With nobody at all in range, a throw-in is lobbed this far infield. */
  throwInDistance: 16,
  /**
   * A player holding the team's shape stays put until their place in it has
   * moved this far from them, plus `shapeSlackPerMetre` for every metre they
   * are from the ball. So players near the ball adjust constantly, while
   * those far from it only shift when the play has really moved.
   */
  shapeSlack: 1,
  shapeSlackPerMetre: 0.12,
  /**
   * However hard a team presses, at most this many players go to the ball:
   * one to close it down and one to cover. The cover stands this many
   * metres off, between the ball and their own goal, and never chases from behind.
   */
  maxPressers: 2,
  coverDistance: 5,
  /** The player already closing down the ball keeps the job unless a team-mate is this much closer. */
  pressSwitchMargin: 2,
  /**
   * A player on the wrong side of the ball (it is between them and their own
   * goal) counts as this much further away when choosing who closes it down,
   * so a defender in front of the ball takes over from one chasing behind it.
   */
  pressFromBehindPenalty: 10,
  /**
   * They attempt a tackle once the ball is within this share of a standing
   * tackle's reach (about 1.6 m). You can try from the full reach.
   */
  tackleRange: 0.65,
  /** They consider a slide tackle when the ball is between these distances away. */
  slideFrom: 2.2,
  slideTo: 4,
  /** Within this distance of the opposition goal line they never just hoof it forward. */
  noClearanceWithin: 35,
  /**
   * When they shoot. With a clear run at goal they keep carrying the ball
   * until they are this close, then shoot.
   */
  shootCloseRange: 10,
  /** With a defender in the way, they shoot from anywhere within this distance (roughly the box). */
  shootRange: 16,
  /** Further out they sometimes try from range, out to this distance, mostly when a defender is in the way. */
  longShotRange: 25,
  /**
   * Chance per second of that long shot just outside shootRange, for a
   * player with shooting power 100. It falls away to nothing at
   * longShotRange, and weaker strikers of the ball try it less.
   */
  longShotChance: 0.4,
  /** With a clear run they are far less tempted: this share of that chance. */
  longShotWhenClear: 0.25,
  /** An opponent this close, and not behind them, makes a player on the ball look for a pass. */
  pressureRadius: 5,
  minPassDistance: 8,
  maxPassDistance: 26,
  /** Their passes are hit this much harder than the bare minimum to arrive, so they are harder to cut out. */
  passFirmness: 1.3,
  /** With time on the ball they only pass to someone at least this far further forward. */
  forwardPassGain: 3,
  /** Under pressure with nothing on ahead, they may pass back, but no further than this. */
  maxBackPass: 10,
  clearanceDistance: 40,
  /** Rough average speed of a pass, for judging how far ahead of a runner to play it. */
  passPace: 14,
  /** A pass is not on if an opponent stands within this distance of its path. */
  laneWidth: 3,
} as const;

/**
 * What each player attribute changes, as [value at a score of 0, value at 100].
 * Most are multipliers on a number defined elsewhere in this file.
 */
export const ATTRIBUTE_EFFECTS = {
  /** Speed: multiplies PLAYER.runSpeed. */
  runSpeed: [0.62, 1.15],
  /** Dribbling: speed with the ball as a share of the player's own running speed, */
  dribbleSpeed: [0.8, 1],
  /** and how sharply they turn with it, as a multiple of PLAYER.acceleration. */
  dribbleAgility: [0.4, 1.8],
  /** Speed again: multiplies SPRINT.speed. A narrower range than runSpeed, but enough for a quick forward to pull away from a slow defender. */
  sprintSpeed: [0.6, 1.2],
  /** Physical: seconds of sprinting in a full energy bar, */
  sprintDuration: [3, 6.5],
  /** and a multiplier on SPRINT.recoveryTime. */
  sprintRecovery: [1.5, 0.6],
  /** Passing: multiplies the speed of a ground pass. */
  passPace: [0.88, 1.12],
  /** Shooting power: multiplies the speed of a shot. */
  shotPower: [0.78, 1.12],
  /**
   * Shooting accuracy also decides how much of it survives hitting the ball
   * hard: at full power a player keeps this share of their accuracy, for the
   * dice and for how near the corner they can place it. A wild shooter must
   * choose power or placement; a great one can have most of both.
   */
  fullPowerControl: [0.4, 0.9],
  /**
   * Shooting curve: how far wide of its target a shot at goal starts out, in
   * radians, before bending back in (0.3 is about 17 degrees: from the edge
   * of the box the ball swings a metre and a half off the straight line).
   * Keepers only partly read the bend: see KEEPER.curveRead.
   */
  shotCurve: [0, 0.3],
  /** Interceptions: multiplies BALL.controlRadius when cutting out an opponent's pass. */
  interceptReach: [0.7, 1.4],
  /** Physical again: multiplies how fast fitness drains over the match. */
  fitnessDrain: [1.6, 0.6],
  /** Vision: the chance of spotting each opportunity to make an attacking run. */
  runChance: [0.2, 1],
} as const;

/**
 * How far off a kick is for each face of the die, worst roll (1) first and
 * a perfect roll (6) last. See sim/dice.ts for how the die is rolled.
 */
export const DICE = {
  /** Ground passes: aim error in radians, and power error as a share of the speed. */
  passAngle: [0.2, 0.1, 0.05, 0.025, 0.01, 0],
  passPower: [0.25, 0.15, 0.08, 0.04, 0.02, 0],
  /** Shots: aim error in radians, rolled with shooting accuracy. */
  shotAngle: [0.22, 0.13, 0.08, 0.045, 0.02, 0],
  /** Shots at goal: error in how steeply the ball leaves the foot, in radians. Over 25 metres, 0.04 is a metre too high or too low. */
  shotLift: [0.1, 0.06, 0.035, 0.02, 0.01, 0],
  /** Lobs and crosses: aim error in radians, and distance error as a share of the distance. */
  lobAngle: [0.28, 0.16, 0.09, 0.05, 0.02, 0],
  lobDistance: [0.3, 0.18, 0.1, 0.05, 0.02, 0],
} as const;

/**
 * How a team's computer-controlled players make decisions. Each team is given one
 * of these in TEAMS below. How well they then carry those decisions out depends
 * on each player's attributes.
 */
export const SKILLS = {
  good: {
    /** Do they read where a moving ball is going, or just run at where it is now? */
    anticipates: true,
    /** Seconds between tackle attempts, and the chance they go through with each one. */
    tackleCooldown: 1,
    tackleChance: 0.7,
    /** Chance, each time they could, of sliding in from further away instead. */
    slideChance: 0.3,
    /** Seconds on the ball before they can do anything with it. */
    decisionTime: 0.4,
    /** Seconds they will dribble before looking for a pass anyway. */
    holdTime: 1.5,
    /** Seconds after a shot is struck before the keeper can dive for it. */
    keeperReaction: 0.2,
    /** Marking: they pick up an attacker who comes within `markRadius` metres of their position, */
    markRadius: 15,
    /** and move this share of the way from their position towards them (1 = stay right with them). */
    markTightness: 0.9,
  },
  decent: {
    anticipates: true,
    tackleCooldown: 1.8,
    tackleChance: 0.5,
    slideChance: 0.2,
    decisionTime: 0.5,
    holdTime: 3.5,
    keeperReaction: 0.25,
    markRadius: 8,
    markTightness: 0.65,
  },
  terrible: {
    anticipates: false,
    tackleCooldown: 2.2,
    tackleChance: 0.3,
    slideChance: 0,
    decisionTime: 1.2,
    holdTime: 3.5,
    keeperReaction: 0.45,
    markRadius: 6,
    markTightness: 0.4,
  },
} as const;

/**
 * How sharp each side's computer-controlled players are. You always play as
 * the home side (attacking to the right), whichever club you pick; each
 * club's formation and style are in data/squads.json.
 */
export const SIDES = {
  home: { skill: 'good' },
  away: { skill: 'decent' },
} as const;

export const CONTROL = {
  /** "Nearest to the ball" measures to where the ball will be this many seconds from now. */
  switchLookAhead: 0.6,
  /**
   * Each time an opponent gets the ball you are given your nearest player
   * without asking, but only if they are this many metres nearer than the
   * one you have. Otherwise you keep your player.
   */
  autoSwitchMargin: 5,
} as const;

/**
 * The slow-motion replay shown after a goal (see sim/replay.ts). It is seen
 * from a camera behind where the shot was struck, looking at the goal. If
 * players would be in the way of the ball from there, the camera is swung
 * round to one side instead.
 */
export const REPLAY = {
  /** How many times a second the action is recorded, and how many seconds are kept. */
  framesPerSecond: 60,
  keep: 9,
  /** The replay starts this long before the shot was struck, and ends this long after the ball crossed the line. */
  beforeShot: 1.2,
  after: 1.2,
  /** If the last kick was longer ago than this (the ball was walked in, say), it starts this long before the goal instead. */
  longestFlight: 3.5,
  /** Playback speed: 1 is full speed. */
  speed: 0.5,
  /** Space skips the replay, but not in its very first moments, in case it was already being pressed. */
  skipAfter: 0.3,

  /**
   * The camera starts this far behind the spot the shot was struck from, this
   * high up. Once the ball is on its way the camera follows it in, staying
   * the same distance behind it, until it is `closestToGoal` metres from the
   * goal at `closeHeight`. That brings the keeper's dive up close.
   */
  cameraBehind: 18,
  cameraHeight: 6,
  closestToGoal: 17,
  closeHeight: 3.6,
  /** It always looks at the middle of the goal at this height. */
  lookAtHeight: 1.2,
  /** How much it sees from side to side: a wider angle makes the goal look further away. */
  fieldOfView: degrees(52),
  /** The ball leaves a fading trail this many seconds long, so the flight of the shot can be followed. */
  trailTime: 0.7,

  /**
   * Choosing the angle. Before a replay is shown, it is tried out from
   * straight behind the shot and from each of these swings round it (see
   * sim/replayCamera.ts), counting how much of it has a player standing
   * between the camera and the ball. They are tried in this order, so put
   * the angles you would rather see first.
   */
  swings: [degrees(20), degrees(-20), degrees(35), degrees(-35), degrees(50), degrees(-50)],
  /**
   * A new angle is only taken if it hides the ball for this much less of the
   * replay (as a share, 0 to 1) than the best one before it in the list.
   * Raise it to stay behind the shot more often.
   */
  worthSwingingFor: 0.08,
  /** For that count, a player is a post this tall and this far across from its middle, in metres. */
  bodyHeight: 1.8,
  bodyRadius: 0.3,
  /** A swung camera must not look along the goal line: its line to the goal makes at least this angle with it. */
  flattestView: degrees(25),
  /** It must also start with the shot in the picture: no further off centre than this share of half the field of view. */
  shotWithinView: 0.75,
} as const;

/**
 * The career: a manager's club in League Two (see src/career). Player
 * ratings are on the same 0-100 scale as data/squads.json, where the
 * Championship averages about 55 and the Premier League about 63.
 */
export const CAREER = {
  /** The year the first season starts in. Real players' ages are worked out from it. */
  firstYear: 2026,
  /**
   * The divisions a career is played in, lowest first. For each: its name,
   * the range that each computer club's average player rating is picked
   * from, and how many clubs go up and come down at the end of a season.
   * Promotion from one must match relegation from the one above. There are
   * no play-offs, and nothing below League Two or above League One yet, so
   * nobody leaves by those ends.
   */
  divisions: {
    leagueTwo: { name: 'League Two', clubRating: [40, 50], promoted: 4, relegated: 0 },
    leagueOne: { name: 'League One', clubRating: [46, 54], promoted: 0, relegated: 4 },
  },
  /** Money the board gives you to spend when you win promotion. */
  promotionPrize: 150_000,
  /** Your own unknown players average this. */
  yourRating: 44,
  /** A player's rating differs from their club's average by up to this much either way. */
  ratingSpread: 6,
  /** How many real players from data/knownPlayers.json your club starts with: its stars. */
  knownPlayers: 1,
  /** The youngest and oldest that unknown players start out. */
  ages: [17, 34],
  /**
   * Age shapes a player. For each year past `peakAge` they have lost this
   * much speed and stamina, and gained this much vision and passing. Younger
   * players are the opposite: quicker and fitter, but they read the game less well.
   */
  peakAge: 27,
  paceLostPerYear: 1.6,
  craftGainedPerYear: 1.2,
  /**
   * Potential: how good a player could become. Up to `mostGrowth` rating
   * points above where a 17-year-old is now, shrinking to nothing by
   * `grownBy`. Older players are already as good as they will get.
   */
  mostGrowth: 26,
  grownBy: 29,
  /**
   * Value, in pounds. A player rated `valueAtRating` is worth `baseValue`,
   * and each rating point multiplies that by `valuePerPoint`. Half of the
   * growth a player still has in them counts towards it too.
   */
  valueAtRating: 40,
  baseValue: 17_000,
  valuePerPoint: 1.1,
  /** Then age: a player this old or younger is worth the first figure times that, and so on down the list. */
  valueByAge: [
    [23, 1.3],
    [28, 1],
    [31, 0.6],
    [34, 0.3],
    [99, 0.1],
  ],
  /**
   * Training (see career/development.ts). After every round each player
   * earns training points, and each whole point raises one attribute by
   * one, until their rating reaches their potential. Eight points make one
   * rating point. A player of `fastLearnerAge` or younger who played in the
   * round earns `pointsPerRound`; the rate falls steadily with age to
   * `slowLearner` times that at `slowLearnerAge` and beyond.
   */
  pointsPerRound: 0.7,
  fastLearnerAge: 20,
  slowLearnerAge: 30,
  slowLearner: 0.15,
  /**
   * Training one thing only has its limit: no attribute can be trained more
   * than this far above the player's potential. Once everything on his plan
   * is there, his training goes into the rest of his game instead.
   */
  specialistLimit: 18,
  /** A player who didn't play in the round learns this much of what he would have. */
  withoutAMatch: 0.4,
  /**
   * Getting old. For each year a player is past `declineFrom`, he loses
   * this many points of speed or stamina every round: at 34 that is about
   * four a season. It gets no faster after `steepestDeclineAt`, and neither
   * score is ever taken below `declineFloor`.
   */
  declineFrom: 30,
  declinePerYearPast: 0.022,
  steepestDeclineAt: 36,
  declineFloor: 25,

  /**
   * Transfers (see career/transfers.ts). You start with `startingMoney` to
   * spend. The market always has `marketSize` players, rated across
   * `marketRating` with the good ones rarer; after every round
   * `marketTurnover` of them are replaced by new faces.
   */
  startingMoney: 40_000,
  marketSize: 24,
  marketRating: [38, 62],
  marketTurnover: 3,
  /** You sell a player for his value, and buy one for his value times this. */
  buyingCosts: 1.15,
  /** Your squad can't be sold down below the first number or built up beyond the second. */
  smallestSquad: 14,
  largestSquad: 24,
  /** How many of your matches in a row can be skipped for a quick result before you must play one. */
  skipsInARow: 3,

  /**
   * Results of matches that aren't played on the pitch. An evenly matched
   * team scores `goalsPerMatch` on average; each rating point a team is
   * better by multiplies its goals by `goalsPerRatingPoint` (and divides the
   * other side's), and the home team's are multiplied by `homeAdvantage`.
   */
  goalsPerMatch: 1.3,
  goalsPerRatingPoint: 1.04,
  homeAdvantage: 1.12,
} as const;

export const MATCH = {
  /** Substitutions each team may make in a match. */
  substitutions: 5,
  goalCelebrationTime: 2.2,
  /**
   * Game seconds in each half. The clock never stops. At GAME_SPEED 0.9
   * this is three minutes on your clock; if you change the speed, change
   * this to 180 times it to keep halves that long.
   */
  halfLength: 162,
  /**
   * The whistle doesn't go in the middle of an attack. If, when time is up,
   * a team has the ball within `attackZone` metres of the goal line it is
   * attacking, play goes on until the attack is over, or for
   * `longestAddedTime` game seconds at most.
   */
  attackZone: 40,
  longestAddedTime: 15,
  /** Seconds the half-time message is shown before the second half kicks off. */
  halfTimePause: 4,
} as const;

/**
 * Fitness: every player starts the match at 100% and tires as it goes on.
 * Unlike sprint energy, it doesn't come back (apart from a little at half-time).
 */
export const FITNESS = {
  /** Share of fitness a typical player loses per minute of play, */
  drainPerMinute: 0.04,
  /** plus this much for every second spent sprinting. */
  drainPerSprintSecond: 0.008,
  /** Share of fitness everyone gets back at half-time. */
  halfTimeRecovery: 0.08,
  /** Top speed at 0% fitness, as a share of the player's speed when fresh. */
  speedWhenSpent: 0.75,
  /** How quickly sprint energy refills at 0% fitness, as a share of normal. */
  recoveryWhenSpent: 0.4,
} as const;

/**
 * Tired players finish badly. "Out of breath" means the sprint bar: empty
 * straight after a long sprint, full again a few seconds later. "Spent"
 * means match fitness, which only goes down.
 */
export const FATIGUE = {
  /** Share of their shooting accuracy a player keeps with an empty sprint bar, */
  shootingOutOfBreath: 0.15,
  /** and at 0% fitness. The two multiply together, then the dice are rolled. */
  shootingWhenSpent: 0.4,
  /** Share of their shot power kept with an empty sprint bar. */
  shotPowerOutOfBreath: 0.72,
  /**
   * On top of the dice, a shot hit with an empty sprint bar can be this many
   * radians off line (about 17 degrees). Scales down as the bar refills.
   */
  wildShotAngle: 0.3,
} as const;

/** Simulation steps per second. Fixed, so physics behaves identically on every machine. */
export const SIMULATION_RATE = 120;

/**
 * How fast the match runs: seconds of the game per second on your clock.
 * Below 1 is slow motion. Everything slows together (players, the ball, the
 * match clock, how long a key must be held), so nothing in the game itself
 * changes: every speed and time elsewhere in this file is in game seconds.
 */
export const GAME_SPEED = 0.9;
