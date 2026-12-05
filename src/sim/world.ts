import { FITNESS, HALF_LENGTH, KEEPER, MATCH, PLAYER, SIDES, SKILLS, SPRINT, TACKLE } from '../config';
import type { Intent } from '../core/input';
import { handleActions } from './actions';
import { driveOutfielder, planTeam } from './ai';
import { updateBall } from './ball';
import { forecastBall } from './forecast';
import {
  agilityOf,
  dribbleAgilityOf,
  dribbleSpeedOf,
  fitnessDrainOf,
  overallOf,
  runSpeedOf,
  sprintDurationOf,
  sprintSpeedOf,
  sprintRecoveryOf,
  CLUB_IDS,
  squadOf,
  type ClubId,
} from './attributes';
import { FORMATIONS, type Slot } from './formations';
import { updateHeader, updateHeaderJump } from './header';
import { updateKeeper, updateSave } from './keeper';
import { FIRST_KICK_OFF, setUpKickOff, updateMatch, updatePossession } from './match';
import { markOffsidePositions } from './offside';
import {
  faceVelocity,
  isOnTheFloor,
  movePlayer,
  runTowards,
  separatePlayers,
  slidePlayer,
} from './player';
import { createRecorder, noteStrike, record, updateReplay } from './replay';
import { limitAim, updateRestart } from './restarts';
import { STYLES } from './tactics';
import { updateTackle } from './tackle';
import { TEAM_IDS, type Player, type TeamId, type TeamState, type World } from './types';

const STANDING_STILL = { x: 0, y: 0 };

/**
 * Sets up a match. The club you choose plays as the home side, which is the
 * one the keyboard drives. Left to itself the opposition is the first other club.
 */
export function createWorld(userClub: ClubId = CLUB_IDS[0], opponent?: ClubId): World {
  const players: Player[] = [];
  const opposition = opponent ?? CLUB_IDS.find((club) => club !== userClub)!;
  const clubs: Record<TeamId, ClubId> = { home: userClub, away: opposition };

  const addPlayer = (team: TeamId, slot: Slot | null, place: number) => {
    const profile = squadOf(clubs[team]).players[place];
    const { number: shirtNumber, name, look, attributes, star } = profile;
    players.push({
      id: players.length,
      profile,
      number: shirtNumber,
      name,
      look,
      attributes,
      overall: overallOf(attributes),
      star: star === true,
      team,
      role: slot ? 'outfield' : 'keeper',
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      facing: 0,
      slot,
      job: 'shape',
      settled: false,
      move: 'none',
      goTo: { x: 0, y: 0 },
      tackleCooldown: 0,
      fitness: 1,
      energy: 1,
      exhausted: false,
      sprinting: false,
      sprintRun: false,
      kickTimer: 0,
      stride: 0,
      action: 'none',
      actionTime: 0,
      diveHeight: 0,
      stunTimer: 0,
    });
  };

  const createTeam = (team: TeamId): TeamState => {
    const squad = squadOf(clubs[team]);
    const formation = FORMATIONS[squad.formation];
    // The squad lists the goalkeeper first, then a player for each formation slot in order.
    addPlayer(team, null, 0);
    formation.forEach((slot, index) => addPlayer(team, slot, index + 1));
    const { name, short, bench } = squad;
    return {
      club: clubs[team],
      name,
      short,
      formationName: squad.formation,
      bench: [...bench],
      subbedOff: [],
      subsLeft: MATCH.substitutions,
      formation,
      style: STYLES[squad.style],
      skill: SKILLS[SIDES[team].skill],
      hasBall: false,
      sinceLostBall: Infinity,
      tackleCooldown: 0,
      offsideLine: HALF_LENGTH,
    };
  };

  const teams = { home: createTeam('home'), away: createTeam('away') };

  const world: World = {
    time: 0,
    players,
    teams,
    kickOffTeam: FIRST_KICK_OFF,
    ball: {
      pos: { x: 0, y: 0, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      owner: null,
      ownedFor: 0,
      heldStillFor: 0,
      lastKicker: null,
      lastStriker: null,
      pickupLock: 0,
      runOnto: null,
      looseFor: 0,
      justKicked: false,
      isShot: false,
      spin: 0,
      fromRestart: null,
    },
    controlled: players[0],
    autoSwitchedFor: null,
    charge: { kind: null, time: 0, armed: true },
    passTarget: null,
    offsideSuspects: new Set(),
    pendingOffside: null,
    passSnapshot: {
      players: players.map(() => ({ x: 0, y: 0, facing: 0 })),
      ball: { x: 0, y: 0, z: 0 },
      team: 'home',
      lineX: 0,
      offender: null,
    },
    review: null,
    restart: null,
    message: '',
    score: { home: 0, away: 0 },
    goals: [],
    phase: 'play',
    recorder: createRecorder(players.length),
    half: 1,
    clock: 0,
    phaseTimer: 0,
  };

  setUpKickOff(world);
  return world;
}

/** Advances the whole game by one fixed time step. */
export function stepWorld(world: World, intent: Intent, dt: number): void {
  const { ball } = world;

  // A goal replay isn't simulated: the recorder moves everyone, then the game kicks off again.
  if (world.phase === 'replay') {
    if (updateReplay(world, intent, dt)) setUpKickOff(world);
    return;
  }
  world.time += dt;

  // What the person at the keyboard wants.
  if (world.phase === 'play' || world.phase === 'restart') handleActions(world, intent, dt);
  if (world.phase === 'play') updateHeader(world, intent);

  // What every computer-controlled player should be doing...
  if (!ball.owner) forecastBall(ball);
  for (const team of TEAM_IDS) planTeam(world, team);

  // ...then move everybody.
  for (const player of world.players) {
    player.kickTimer = Math.max(0, player.kickTimer - dt);
    player.stunTimer = Math.max(0, player.stunTimer - dt);
    player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
    if (world.phase === 'play') tire(player, dt);
    if (player.action === 'dive' || player.action === 'jump') updateSave(player, dt);
    else if (player.action === 'header') updateHeaderJump(player, dt);
    else if (player.action !== 'none') updateTackle(world, player, dt);
    movePlayerForStep(world, player, intent, dt);
  }
  separatePlayers(world.players);

  // Then the ball, and finally the rules.
  const ballXBefore = ball.pos.x;
  updateBall(world, dt);
  if (world.phase === 'restart') updateRestart(world, dt);
  if (ball.justKicked) {
    markOffsidePositions(world);
    noteStrike(world);
    ball.justKicked = false;
  }
  if (world.phase === 'play' || world.phase === 'goal') record(world, dt);
  updatePossession(world, dt);
  updateMatch(world, ballXBefore, dt);
}

/**
 * Drains a player's energy while they sprint and refills it while they don't.
 * Returns true if they are sprinting this step.
 */
function updateEnergy(player: Player, wantsToSprint: boolean, dt: number): boolean {
  const sprinting = wantsToSprint && !player.exhausted;

  if (sprinting) {
    player.energy = Math.max(0, player.energy - dt / sprintDurationOf(player));
    if (player.energy === 0) player.exhausted = true;
  } else {
    player.energy = Math.min(1, player.energy + dt / sprintRecoveryOf(player));
    if (player.energy >= SPRINT.restartLevel) player.exhausted = false;
  }
  player.sprinting = sprinting;
  return sprinting;
}

/** Wears down a player's match fitness: steadily while the ball is in play, and faster while sprinting. */
function tire(player: Player, dt: number): void {
  const sprintCost = player.sprinting ? FITNESS.drainPerSprintSecond : 0;
  player.fitness = Math.max(0, player.fitness - (fitnessDrainOf(player) + sprintCost) * dt);
}

/** Decides what is driving this player right now, and moves them accordingly. */
function movePlayerForStep(world: World, player: Player, intent: Intent, dt: number): void {
  const { ball } = world;

  const interval = world.phase === 'halfTime' || world.phase === 'fullTime';
  if (world.review) {
    // An offside replay is a freeze-frame: nobody moves until it is over.
    player.vel.x = 0;
    player.vel.y = 0;
  } else if (player.action === 'jump' || player.action === 'header' || interval) {
    // In the air (no steering until they land), or the whistle has gone.
    movePlayer(player, STANDING_STILL, PLAYER.runSpeed, dt);
  } else if (isOnTheFloor(player)) {
    const friction = player.action === 'dive' ? KEEPER.diveFriction : TACKLE.slideFriction;
    slidePlayer(player, friction, dt);
  } else if (player === world.restart?.taker) {
    // Standing over a set piece: the arrows turn the taker instead of moving them.
    movePlayer(player, STANDING_STILL, PLAYER.runSpeed, dt);
    const aiming = intent.move.x !== 0 || intent.move.y !== 0;
    if (player === world.controlled && aiming) {
      player.facing = limitAim(world.restart, Math.atan2(intent.move.y, intent.move.x));
    }
  } else if (player.action === 'standingTackle' && ball.owner && ball.owner.team !== player.team) {
    // A standing tackle is a lunge: they go for the ball flat out without being steered.
    runTowards(player, ball.pos, sprintSpeedOf(player, false), dt);
    faceVelocity(player, dt);
  } else if (player.stunTimer > 0 || world.restart?.kind === 'kickOff') {
    // Stunned, or waiting in their own half for the kick-off to be taken.
    movePlayer(player, STANDING_STILL, PLAYER.runSpeed, dt);
  } else if (player === world.controlled) {
    const hasBall = ball.owner === player;
    let maxSpeed = hasBall ? dribbleSpeedOf(player) : runSpeedOf(player);
    // With the ball, how sharply they can turn depends on their dribbling,
    // and less so at a sprint. Without it, anyone at sprinting pace has
    // momentum (see agilityOf).
    let agility = hasBall ? dribbleAgilityOf(player) : agilityOf(player);

    const moving = intent.move.x !== 0 || intent.move.y !== 0;
    if (updateEnergy(player, intent.sprint && moving, dt)) maxSpeed = sprintSpeedOf(player, hasBall);
    if (hasBall && player.sprinting) agility *= SPRINT.dribbleAgility;

    movePlayer(player, intent.move, maxSpeed, dt, agility);
    faceVelocity(player, dt);
  } else if (player.role === 'keeper') {
    updateEnergy(player, false, dt);
    updateKeeper(world, player, dt);
  } else if (world.phase !== 'goal') {
    // Every job but holding the team's shape may call for a sprint.
    updateEnergy(player, player.job !== 'shape' && player.sprintRun, dt);
    driveOutfielder(world, player, dt);
  } else {
    movePlayer(player, STANDING_STILL, PLAYER.runSpeed, dt);
  }
}
