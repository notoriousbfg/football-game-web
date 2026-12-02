import { SIMULATION_RATE } from './config';
import { Keyboard } from './core/input';
import { startLoop } from './core/loop';
import { Hud } from './render/hud';
import { Renderer } from './render/renderer';
import { createWorld, stepWorld } from './sim/world';

/**
 * Wires the three parts of the game together:
 *
 *   input  ->  simulation (sim/)  ->  picture (render/)
 *
 * The simulation knows nothing about the screen or the keyboard, and the
 * renderer never changes the simulation.
 */

const canvas = document.getElementById('game') as HTMLCanvasElement;

const world = createWorld();
const keyboard = new Keyboard(window);
const renderer = new Renderer(canvas, world);
const hud = new Hud();

let paused = false;

startLoop(
  1 / SIMULATION_RATE,
  (dt) => {
    // Keep reading the keyboard while paused so stale key presses don't fire on resume.
    const intent = keyboard.sample();
    if (!paused) stepWorld(world, intent, dt);
  },
  (frameTime) => {
    renderer.render(paused ? 0 : frameTime);
    hud.update(world, paused);
  },
);

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'KeyP') paused = !paused;

  // At full time, Enter starts again from scratch.
  if (event.code === 'Enter' && world.phase === 'fullTime') location.reload();

  // Browsers only allow fullscreen in response to a key press or click.
  if (event.code === 'KeyF') {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
});
