import { ATTACK, HALF_LENGTH, HALF_WIDTH, OFFSIDE, PITCH, SPRINT } from '../config';
import { clamp } from '../core/math';
import { runChanceOf } from './attributes';
import { ballFromOwnGoal } from './tactics';
import { attackDirection, type Player, type TeamId, type World } from './types';

/**
 * Movement off the ball when a team is attacking.
 *
 * Every player already has a place in the team's shape. This module moves
 * some of them out of it to make something happen. Which move a player makes
 * depends on their role and on where the ball is, and whether they make it
 * at all depends on their vision:
 *
 *   overlap  - a full-back runs past the ball down the touchline
 *   short    - the nearest midfielder comes towards the ball to offer a pass
 *   decoy    - a forward sprints away to drag a defender with them
 *   cross    - forwards attack the near post, penalty spot and far post
 *   edge     - midfielders wait on the edge of the box for a shot
 *
 * Positions are worked out "from own goal": metres up the pitch from the
 * team's own goal line (0) to the opposition's (105), so the same code
 * serves both teams.
 */
export function planAttack(world: World, team: TeamId): void {
  const { ball, players } = world;
  const state = world.teams[team];
  const direction = attackDirection(team);

  const ballDepth = ballFromOwnGoal(team, ball);
  const ballY = ball.pos.y;
  const ballSide = ballY >= 0 ? 1 : -1;
  const ballIsWide = Math.abs(ballY) > ATTACK.wideChannel;
  const inFinalThird = ballDepth > ATTACK.finalThird;
  const crossIsOn = inFinalThird && ballIsWide;
  const furthestForward = state.offsideLine - OFFSIDE.safetyMargin;

  // Depths that several moves aim for.
  const edgeOfBox = PITCH.length - PITCH.penaltyAreaDepth - ATTACK.edgeOfBoxGap;
  const sixYardLine = PITCH.length - PITCH.goalAreaDepth - 1;
  const penaltySpot = PITCH.length - PITCH.penaltySpotDistance;

  const supporter = nearestMidfielder(world, team);
  let strikersPlaced = 0;
  let sprinters = 0;

  for (const player of players) {
    if (player.team !== team || !player.slot || player === ball.owner) continue;
    const { slot } = player;
    const onBallSide = slot.side * ballSide > 0;

    // Time is divided into windows, out of step for each player. In each
    // window a player either spots the chance to make a move or doesn't,
    // depending on their vision.
    const window = Math.floor((world.time + player.id * ATTACK.runStagger) / ATTACK.runPeriod);
    if (chanceFor(player.id, window) > runChanceOf(player)) continue;

    // Forwards also alternate between holding their position and running,
    // so they don't all go at once.
    const isRunning = window % 2 === 0;

    switch (slot.role) {
      case 'fullBack': {
        const ballAhead = ballDepth > ATTACK.overlapFrom && ballDepth < sixYardLine;
        if (onBallSide && ballIsWide && ballAhead) {
          const depth = Math.min(ballDepth + ATTACK.overlapLead, furthestForward);
          setRun(player, direction, depth, slot.side * (HALF_WIDTH - ATTACK.touchlineGap), 'overlap');
        }
        break;
      }

      case 'midfielder': {
        if (inFinalThird && slot.side !== 0) {
          setRun(player, direction, edgeOfBox, Math.sign(slot.side) * ATTACK.edgeOfBoxWidth, 'edge');
        } else if (player === supporter) {
          // Towards the ball, a little behind it and to the player's own side.
          const side = player.pos.y >= ballY ? 1 : -1;
          const depth = ballDepth - ATTACK.shortDepth;
          setRun(player, direction, depth, ballY + side * ATTACK.shortWidth, 'short');
        }
        break;
      }

      case 'winger': {
        if (crossIsOn && !onBallSide) {
          setRun(player, direction, Math.min(sixYardLine, furthestForward), -ballSide * ATTACK.farPost, 'cross');
        } else if (!onBallSide && isRunning && !inFinalThird) {
          // Cut inside across the full-back, opening the wing behind.
          setRun(player, direction, furthestForward, slot.side * ATTACK.insideChannel, 'decoy');
        }
        break;
      }

      case 'striker': {
        if (crossIsOn) {
          // First striker to the near post, a second to the penalty spot.
          const nearPost = strikersPlaced === 0;
          const depth = nearPost ? sixYardLine : penaltySpot;
          const y = nearPost ? ballSide * ATTACK.nearPost : -ballSide * ATTACK.nearPost;
          setRun(player, direction, Math.min(depth, furthestForward), y, 'cross');
          strikersPlaced++;
        } else if (isRunning && !inFinalThird) {
          // Spin into the channel on the ball's side, taking a centre-back along.
          setRun(player, direction, furthestForward, ballSide * ATTACK.channel, 'decoy');
        }
        break;
      }

      case 'centreBack':
        break;
    }

    // One or two of the runs going forward are made at a sprint.
    if (sprinters < SPRINT.maxRunners && shouldSprint(world, player)) {
      player.sprintRun = true;
      sprinters++;
    }
  }
}

/**
 * A run forward is worth sprinting if it is long enough and the player has
 * the energy. Once started they keep going until they arrive or run out, so
 * a player you switch to may have little sprint left.
 */
function shouldSprint(world: World, player: Player): boolean {
  const goingForward = player.move === 'overlap' || player.move === 'decoy' || player.move === 'cross';
  if (!goingForward || player === world.controlled || player.exhausted) return false;

  const distance = Math.hypot(player.goTo.x - player.pos.x, player.goTo.y - player.pos.y);
  if (player.sprinting) return distance > 1;
  return distance >= SPRINT.runMinDistance && player.energy >= SPRINT.runMinEnergy;
}

/**
 * A repeatable "random" number from 0 to 1 for one player in one time window.
 * It has to give the same answer on every step of the window, so that a
 * player doesn't start a run and abandon it a moment later.
 */
function chanceFor(playerId: number, window: number): number {
  const mixed = Math.sin(playerId * 127.1 + window * 311.7) * 43758.5453;
  return mixed - Math.floor(mixed);
}

/** Sends a player on a run to a spot given as depth from own goal and position across the pitch. */
function setRun(player: Player, direction: number, fromOwnGoal: number, y: number, move: Player['move']): void {
  const limitY = HALF_WIDTH - 1;
  player.job = 'run';
  player.move = move;
  player.goTo.x = (clamp(fromOwnGoal, 0, PITCH.length - 1) - HALF_LENGTH) * direction;
  player.goTo.y = clamp(y, -limitY, limitY);
}

function nearestMidfielder(world: World, team: TeamId): Player | null {
  const { ball } = world;
  let nearest: Player | null = null;
  let nearestDistance = Infinity;

  for (const player of world.players) {
    if (player.team !== team || player.slot?.role !== 'midfielder' || player === ball.owner) continue;
    const distance = Math.hypot(player.pos.x - ball.pos.x, player.pos.y - ball.pos.y);
    if (distance < nearestDistance) {
      nearest = player;
      nearestDistance = distance;
    }
  }

  return nearest;
}
