import { MATCH } from '../config';
import { drawControlsKeyboard } from './controlsKeyboard';
import { TEAM_IDS, type Goal, type World } from '../sim/types';

/** Milliseconds without mouse movement before the pointer is hidden. */
const POINTER_IDLE_TIME = 2500;

/**
 * Score, messages and the controls panel are ordinary HTML on top of the
 * canvas: sharp text at any size, styled in index.html. The page is only
 * touched when something actually changes.
 */
export class Hud {
  private readonly score = document.getElementById('score')!;
  private readonly clock = document.getElementById('clock')!;
  private readonly banner = document.getElementById('banner')!;
  private readonly card = document.getElementById('player-card')!;
  private readonly replayTag = document.getElementById('replay-tag')!;
  private readonly continueTag = document.getElementById('continue-tag')!;
  private readonly scorers = document.getElementById('scorers')!;
  private readonly scorerLists = {
    home: document.getElementById('scorers-home')!,
    away: document.getElementById('scorers-away')!,
  };
  private shownScorers = '';
  private shownScore = '';
  private shownClock = '';
  private shownBanner = '';
  private shownCard = '';

  constructor() {
    const button = document.getElementById('controls-button')!;
    const panel = document.getElementById('controls-panel')!;
    drawControlsKeyboard(document.getElementById('controls-keyboard')!);
    const toggle = () => {
      panel.hidden = !panel.hidden;
      // Give the keyboard back to the game, or Space would press the button again.
      button.blur();
    };
    button.addEventListener('click', toggle);
    // H does the same, for when the mouse pointer is hidden.
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyH' && !event.repeat) toggle();
    });

    this.hideIdlePointer();
  }

  /**
   * The mouse pointer disappears after a few seconds without moving, and
   * is never shown in fullscreen. The hiding itself is a CSS rule in
   * index.html; this just adds and removes the classes.
   */
  private hideIdlePointer(): void {
    const { body } = document;
    let timer = 0;

    const hideSoon = () => {
      body.classList.remove('pointer-idle');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => body.classList.add('pointer-idle'), POINTER_IDLE_TIME);
    };
    window.addEventListener('mousemove', hideSoon);
    hideSoon();

    document.addEventListener('fullscreenchange', () => {
      body.classList.toggle('fullscreen', document.fullscreenElement !== null);
    });
  }

  update(world: World, paused: boolean): void {
    const { home, away } = world.teams;
    const score = `${home.short} ${world.score.home} - ${world.score.away} ${away.short}`;
    if (score !== this.shownScore) {
      this.score.textContent = score;
      this.shownScore = score;
    }

    // A football clock: each half stands for 45 minutes, so it runs to 45:00
    // and then from 45:00 to 90:00. Time added on while the whistle waits
    // for an attack is shown separately, as in "45:00 +1:20".
    const HALF = 45 * 60;
    const played = Math.floor((world.clock / MATCH.halfLength) * HALF + 1e-6);
    const start = (world.half - 1) * HALF;
    const added = Math.max(0, played - HALF);
    let clock = minutesAndSeconds(start + Math.min(played, HALF));
    if (added > 0) clock += ` +${minutesAndSeconds(added)}`;
    if (clock !== this.shownClock) {
      this.clock.textContent = clock;
      this.shownClock = clock;
    }

    const banner = paused ? 'PAUSED' : world.message;
    if (banner !== this.shownBanner) {
      this.banner.textContent = banner;
      this.banner.style.visibility = banner ? 'visible' : 'hidden';
      this.shownBanner = banner;
    }

    this.replayTag.hidden = world.phase !== 'replay';
    this.continueTag.hidden = world.phase !== 'fullTime';
    this.updateScorers(world, paused);

    // Who you are controlling: shirt number, name, star, overall rating and fitness.
    const { number, name, star, overall, fitness } = world.controlled;
    const card = `${number}  ${name.toUpperCase()}${star ? ' \u2605' : ''}  ${overall}   FIT ${Math.round(fitness * 100)}%`;
    if (card !== this.shownCard) {
      this.card.textContent = card;
      this.shownCard = card;
    }
  }

  /** The list of goalscorers: on show while paused and at half and full time. */
  private updateScorers(world: World, paused: boolean): void {
    const show = paused || world.phase === 'halfTime' || world.phase === 'fullTime';
    // A short description of what should be on screen, to tell when it changes.
    const key = show ? `${world.goals.length}` : 'hidden';
    if (key === this.shownScorers) return;
    this.shownScorers = key;

    this.scorers.hidden = !show;
    if (!show) return;

    for (const team of TEAM_IDS) {
      const heading = document.createElement('h3');
      heading.textContent = `${world.teams[team].name.toUpperCase()} ${world.score[team]}`;
      const lines = scorerLines(world.goals.filter((goal) => goal.team === team)).map((text) => {
        const line = document.createElement('p');
        line.textContent = text;
        return line;
      });
      this.scorerLists[team].replaceChildren(heading, ...lines);
    }
  }
}

/**
 * One line per scorer with the minutes of all their goals, in the order they
 * first scored: "EVANILSON 12' 67'". Own goals are listed separately, marked (OG).
 */
function scorerLines(goals: Goal[]): string[] {
  const minutes = new Map<string, string[]>();
  for (const goal of goals) {
    const name = `${goal.scorer.toUpperCase()}${goal.ownGoal ? ' (OG)' : ''}`;
    const list = minutes.get(name) ?? [];
    list.push(`${goal.minute}'`);
    minutes.set(name, list);
  }
  return [...minutes].map(([name, list]) => `${name} ${list.join(' ')}`);
}

/** Seconds written as minutes:seconds, like 7:05. */
function minutesAndSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
