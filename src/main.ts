import { GAME_SPEED, SIMULATION_RATE } from './config';
import { clubIdOf, keepLineUp, squadFor, whoPlayed } from './career/matchDay';
import { createCareer } from './career/newCareer';
import { canSkip, playRound, startNextSeason, yourNextFixture } from './career/season';
import { loadCareer, saveCareer } from './career/storage';
import type { Career } from './career/types';
import { Keyboard } from './core/input';
import { startLoop } from './core/loop';
import { keepPlayableOffline } from './core/offline';
import { CareerScreen } from './render/careerScreen';
import { showHome } from './render/homeScreen';
import { Hud } from './render/hud';
import { LineupScreen } from './render/lineupScreen';
import { askAboutClub } from './render/newClubScreen';
import { addKits, kitsFrom } from './render/palette';
import { Renderer } from './render/renderer';
import { Renderer3D } from './render3d/renderer3d';
import { chooseFixture } from './render/teamSelect';
import { TransfersScreen } from './render/transfersScreen';
import { squadOf, type Squad } from './sim/attributes';
import { USER_TEAM, type World } from './sim/types';
import { createWorld, stepWorld } from './sim/world';

/**
 * Wires the parts of the game together.
 *
 * A match is three parts in a line:
 *
 *   input  ->  simulation (sim/)  ->  picture (render/)
 *
 * The simulation knows nothing about the screen or the keyboard, and the
 * renderer never changes the simulation.
 *
 * Around the matches is the career (career/): its rules change the saved
 * career, and its screens (in render/) show it. This file decides which
 * screen is up, and carries a match's result back into the career.
 */

/**
 * Set when a career match finishes, so that the page comes back to the
 * career and not the home screen when it next loads. Unlike the saved career, this
 * note is forgotten when the tab is closed.
 */
const BACK_TO_CAREER = 'football.backToCareer';

/**
 * The match is drawn in 3D. Adding ?2d to the page's address draws it with
 * the original pixel-art renderer instead: same match, different picture.
 */
const PIXEL_ART = new URLSearchParams(location.search).has('2d');

/** Moments in a match that whoever started it may want to hear about. */
interface MatchEvents {
  /** The team has been picked and the match is under way. */
  kickOff?(world: World): void;
  /** The final whistle has just gone. */
  fullTime?(world: World): void;
}

/** Starts a match. Yours is the squad the keyboard drives. */
function startMatch(yours: Squad, opponent: Squad, events: MatchEvents = {}): void {
  const canvas = document.getElementById('game') as HTMLCanvasElement;

  const world = createWorld(yours, opponent);
  const keyboard = new Keyboard(window);
  const renderer = PIXEL_ART ? new Renderer(canvas, world) : new Renderer3D(canvas, world);
  const hud = new Hud();
  const lineup = new LineupScreen(world);
  // The match starts on the line-up screen, so the team can be picked before kick-off.
  lineup.toggle();

  let paused = false;
  let kickedOff = false;
  let finished = false;

  startLoop(
    1 / SIMULATION_RATE,
    GAME_SPEED,
    (dt) => {
      // Keep reading the keyboard while paused so stale key presses don't fire on resume.
      const intent = keyboard.sample();
      // The match also stands still while the line-up screen is open.
      if (paused || lineup.isOpen) return;
      if (!kickedOff) {
        kickedOff = true;
        events.kickOff?.(world);
      }
      stepWorld(world, intent, dt);
      // Told at the whistle, not when you leave: the result must count
      // however the page is left (Enter, a refresh, or closing the tab).
      if (!finished && world.phase === 'fullTime') {
        finished = true;
        events.fullTime?.(world);
      }
    },
    (frameTime) => {
      renderer.render(paused || lineup.isOpen ? 0 : frameTime);
      hud.update(world, paused);
    },
  );

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyP') paused = !paused;
    // L opens and closes the line-up screen; Escape or Enter also close it.
    const closes = lineup.isOpen && (event.code === 'Escape' || event.code === 'Enter');
    if (event.code === 'KeyL' || closes) lineup.toggle();

    // At full time, Enter leaves the match: the page starts afresh.
    if (event.code === 'Enter' && world.phase === 'fullTime') location.reload();

    // Browsers only allow fullscreen in response to a key press or click.
    if (event.code === 'KeyF') {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    }
  });
}

/** The manager's office, for as long as the career is open. */
function openCareer(career: Career): void {
  const screen = new CareerScreen({
    play() {
      const fixture = yourNextFixture(career);
      if (!fixture) return;
      const opponent = fixture.home === career.you ? fixture.away : fixture.home;
      for (const club of [career.you, opponent]) addKits(clubIdOf(club), kitsFrom(career.clubs[club].colours));

      screen.hide();
      startMatch(squadFor(career, career.you), squadFor(career, opponent), {
        // The team you send out is the one you start with next time.
        kickOff(world) {
          keepLineUp(career, world, USER_TEAM);
          saveCareer(career);
        },
        fullTime(world) {
          const { home: yourGoals, away: theirGoals } = world.score;
          playRound(career, { yourGoals, theirGoals, played: whoPlayed(world, USER_TEAM) });
          saveCareer(career);
          sessionStorage.setItem(BACK_TO_CAREER, 'yes');
        },
      });
    },
    // A change of training plan is already made by the time this is called.
    save: () => saveCareer(career),
    transfers: () => transfers.show(career),
    skip() {
      if (!canSkip(career)) return;
      playRound(career);
      saveCareer(career);
      screen.show(career);
    },
    nextSeason() {
      startNextSeason(career);
      saveCareer(career);
      screen.show(career);
    },
    // Reloading the page is the way back to the home screen.
    leave: () => location.reload(),
  });
  const transfers = new TransfersScreen({
    save: () => saveCareer(career),
    back: () => screen.show(career),
  });
  screen.show(career);
}

/** Decides what to show when the page opens. Nothing of a match runs until one is chosen. */
async function start(): Promise<void> {
  const saved = loadCareer();

  // Straight back to the career after one of its matches.
  const fromCareerMatch = sessionStorage.getItem(BACK_TO_CAREER) !== null;
  sessionStorage.removeItem(BACK_TO_CAREER);
  if (saved && fromCareerMatch) {
    openCareer(saved);
    return;
  }

  const choice = await showHome(saved);
  if (choice === 'continueCareer' && saved) {
    openCareer(saved);
  } else if (choice === 'newCareer') {
    const club = await askAboutClub();
    // Backed out: reloading the page returns to the home screen.
    if (!club) return location.reload();
    const career = createCareer(club);
    saveCareer(career);
    openCareer(career);
  } else {
    const { you, opponent } = await chooseFixture();
    startMatch(squadOf(you), squadOf(opponent));
  }
}

void start();

keepPlayableOffline();
