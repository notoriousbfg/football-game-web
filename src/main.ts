import { GAME_SPEED, SIMULATION_RATE } from './config';
import { Keyboard } from './core/input';
import { startLoop } from './core/loop';
import { keepPlayableOffline } from './core/offline';
import { Hud } from './render/hud';
import { LineupScreen } from './render/lineupScreen';
import { Renderer } from './render/renderer';
import { chooseFixture, type Fixture } from './render/teamSelect';
import { createWorld, stepWorld } from './sim/world';

/**
 * Wires the three parts of the game together:
 *
 *   input  ->  simulation (sim/)  ->  picture (render/)
 *
 * The simulation knows nothing about the screen or the keyboard, and the
 * renderer never changes the simulation.
 */

/** Starts a match between the chosen clubs. */
function startMatch({ you, opponent }: Fixture): void {
  const canvas = document.getElementById('game') as HTMLCanvasElement;

  const world = createWorld(you, opponent);
  const keyboard = new Keyboard(window);
  const renderer = new Renderer(canvas, world);
  const hud = new Hud();
  const lineup = new LineupScreen(world);
  // The match starts on the line-up screen, so the team can be picked before kick-off.
  lineup.toggle();

  let paused = false;

  startLoop(
    1 / SIMULATION_RATE,
    GAME_SPEED,
    (dt) => {
      // Keep reading the keyboard while paused so stale key presses don't fire on resume.
      const intent = keyboard.sample();
      // The match also stands still while the line-up screen is open.
      if (!paused && !lineup.isOpen) stepWorld(world, intent, dt);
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

    // At full time, Enter starts again from scratch.
    if (event.code === 'Enter' && world.phase === 'fullTime') location.reload();

    // Browsers only allow fullscreen in response to a key press or click.
    if (event.code === 'KeyF') {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    }
  });
}

// Nothing runs until the clubs have been picked. Reloading the page (Enter at
// full time) comes back here.
void chooseFixture().then(startMatch);

keepPlayableOffline();
