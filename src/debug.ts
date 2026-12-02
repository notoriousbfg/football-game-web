import { Hud } from './render/hud';
import { Renderer } from './render/renderer';
import { chooseFixture } from './render/teamSelect';
import { createWorld, stepWorld } from './sim/world';
const mk = (o: object = {}) => ({ move: { x: 0, y: 0 }, pass: false, lob: false, shoot: false, sprint: false, tackle: false, switchPlayer: false, head: false, ...o });
const picks = (new URLSearchParams(location.search).get('pick') ?? '').split('').map(Number);
void chooseFixture().then(({ you, opponent }) => {
  const world = createWorld(you, opponent);
  for (let i = 0; i < 30; i++) stepWorld(world, mk(), 1 / 120);
  new Renderer(document.getElementById('game') as HTMLCanvasElement, world).render(0);
  new Hud().update(world, false);
});
const click = () => { const n = picks.shift(); if (n === undefined) return; (document.querySelectorAll('#team-select button')[n] as HTMLElement).click(); setTimeout(click, 0); };
click();
