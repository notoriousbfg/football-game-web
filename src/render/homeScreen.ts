import type { Career } from '../career/types';
import { button, element } from './dom';

/** What can be chosen on the home screen. */
export type HomeChoice = 'newCareer' | 'continueCareer' | 'match';

/**
 * The first screen: start a career, carry on with the saved one, or just
 * play a match. Click, or use the arrow keys and Enter. The returned
 * promise settles once a choice is made, and the screen hides itself.
 */
export function showHome(saved: Career | null): Promise<HomeChoice> {
  const root = document.getElementById('home')!;
  const menu = document.getElementById('home-menu')!;
  const note = document.getElementById('home-note')!;

  return new Promise((resolve) => {
    let highlighted = 0;
    // Starting a new career wipes the saved one, so that takes a second press.
    let sureAboutNew = saved === null;

    const choose = (choice: HomeChoice) => {
      if (choice === 'continueCareer' && !saved) return;
      if (choice === 'newCareer' && !sureAboutNew) {
        sureAboutNew = true;
        note.textContent = 'THIS REPLACES YOUR SAVED CAREER. PRESS AGAIN TO GO AHEAD.';
        return;
      }
      window.removeEventListener('keydown', onKey);
      root.hidden = true;
      resolve(choice);
    };

    const yourClub = saved ? saved.clubs[saved.you].name.toUpperCase() : '';
    const options: { choice: HomeChoice; text: string; detail: string }[] = [
      { choice: 'newCareer', text: 'NEW CAREER', detail: 'TAKE A NEW CLUB UP FROM LEAGUE TWO' },
      {
        choice: 'continueCareer',
        text: 'CONTINUE CAREER',
        detail: saved ? `${yourClub} · SEASON ${saved.season}` : 'NO SAVED CAREER YET',
      },
      { choice: 'match', text: 'PLAY A MATCH', detail: 'ANY TWO CLUBS, JUST FOR FUN' },
    ];
    const buttons = options.map(({ choice, text, detail }, index) => {
      const made = button(text, () => choose(choice));
      made.append(element('span', 'detail', detail));
      made.disabled = choice === 'continueCareer' && !saved;
      made.addEventListener('mouseenter', () => highlight(index));
      return made;
    });
    menu.replaceChildren(...buttons);

    const highlight = (index: number) => {
      highlighted = index;
      buttons.forEach((made, i) => made.classList.toggle('picked', i === highlighted));
    };

    const onKey = (event: KeyboardEvent) => {
      const step = event.code === 'ArrowDown' ? 1 : event.code === 'ArrowUp' ? -1 : 0;
      if (step !== 0) {
        event.preventDefault();
        // Skips over an option that can't be chosen.
        let next = highlighted;
        do next = (next + step + buttons.length) % buttons.length;
        while (buttons[next].disabled);
        highlight(next);
      }
      if ((event.code === 'Enter' || event.code === 'Space') && !event.repeat) choose(options[highlighted].choice);
    };

    window.addEventListener('keydown', onKey);
    note.textContent = '';
    root.hidden = false;
    // Start on "continue" if there is something to continue.
    highlight(saved ? 1 : 0);
  });
}
