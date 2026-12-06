import type { ClubChoices } from '../career/newCareer';
import { FORMATIONS, type FormationName } from '../sim/formations';
import { STYLES, type StyleName } from '../sim/tactics';
import { button, dropdown, element } from './dom';

/** The colours a new club's shirts and shorts can be. */
const SHIRTS = ['#b8322e', '#d8762a', '#d8b23a', '#4f9a5c', '#3a8a8a', '#2f5fa8', '#24345a', '#7a3a9a', '#7a2a3c', '#e6e4dc', '#1e1e22'];
const SHORTS = ['#e6e4dc', '#1e1e22', '#24345a', '#b8322e', '#2f5fa8', '#d8b23a', '#4f9a5c'];

/** How each style of play is described to someone choosing one. */
const STYLE_NAMES: Record<StyleName, string> = {
  totalFootball: 'TOTAL FOOTBALL',
  counterpress: 'COUNTERPRESS',
  modernBlock: 'MODERN BLOCK',
};

/**
 * The screen where a new career's club is made: its name, colours, and how
 * it sets up. The returned promise settles with the choices, or with null
 * if you go back.
 */
export function askAboutClub(): Promise<ClubChoices | null> {
  const root = document.getElementById('new-club')!;
  const form = document.getElementById('new-club-form')!;

  return new Promise((resolve) => {
    const choices: ClubChoices = {
      name: '',
      short: '',
      colours: { shirt: SHIRTS[0], shorts: SHORTS[0] },
      formation: '442',
      style: 'counterpress',
    };

    const name = element('input');
    name.maxLength = 22;
    name.placeholder = 'E.G. PORT VALE ROVERS';
    const short = element('input', 'short');
    short.maxLength = 3;
    // The three letters follow the name until you type your own.
    let ownShort = false;
    name.addEventListener('input', () => {
      choices.name = name.value.trim();
      if (!ownShort) short.value = shortFor(choices.name);
      choices.short = short.value;
      start.disabled = choices.name === '';
    });
    short.addEventListener('input', () => {
      ownShort = short.value !== '';
      short.value = short.value.toUpperCase();
      choices.short = short.value;
    });

    const shirt = swatches(SHIRTS, choices.colours.shirt, (colour) => (choices.colours.shirt = colour));
    const shorts = swatches(SHORTS, choices.colours.shorts, (colour) => (choices.colours.shorts = colour));

    const formations = Object.keys(FORMATIONS) as FormationName[];
    const formation = dropdown(
      formations.map((each) => each.split('').join('-')),
      formations.indexOf(choices.formation),
      (index) => (choices.formation = formations[index]),
    );
    const styles = Object.keys(STYLES) as StyleName[];
    const style = options(
      styles.map((each) => STYLE_NAMES[each]),
      styles.indexOf(choices.style),
      (index) => (choices.style = styles[index]),
    );

    const finish = (result: ClubChoices | null) => {
      root.hidden = true;
      resolve(result);
    };
    const start = button('START CAREER', () => {
      if (choices.short === '') choices.short = shortFor(choices.name);
      finish(choices);
    }, 'go');
    start.disabled = true;
    const buttons = element('div', 'buttons');
    buttons.append(start, button('BACK', () => finish(null)));

    form.replaceChildren(
      row('CLUB NAME', name),
      row('SCOREBOARD NAME', short),
      row('SHIRTS', shirt),
      row('SHORTS', shorts),
      row('FORMATION', formation),
      row('STYLE OF PLAY', style),
      buttons,
    );
    // Enter in the name box starts the career, as long as there is a name.
    name.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && !start.disabled) start.click();
    });

    root.hidden = false;
    name.focus();
  });
}

/** Three letters for the scoreboard: initials if the name has three words or more, else its first three letters. */
function shortFor(name: string): string {
  const words = name.toUpperCase().split(/\s+/).filter(Boolean);
  const letters = words.length >= 3 ? words.map((word) => word[0]).join('') : words.join('');
  return letters.replace(/[^A-Z0-9]/g, '').slice(0, 3);
}

/** A label with something to fill in beside it. */
function row(label: string, field: HTMLElement): HTMLElement {
  const made = element('label', 'row');
  made.append(element('span', 'label', label), field);
  return made;
}

/** A line of coloured squares to pick one colour from. */
function swatches(colours: string[], chosen: string, onPick: (colour: string) => void): HTMLElement {
  const texts = colours.map(() => '');
  const made = options(texts, colours.indexOf(chosen), (index) => onPick(colours[index]));
  made.classList.add('swatches');
  Array.from(made.children).forEach((child, index) => ((child as HTMLElement).style.background = colours[index]));
  return made;
}

/** A line of buttons, one of which is picked at a time. */
function options(texts: string[], chosen: number, onPick: (index: number) => void): HTMLElement {
  const made = element('div', 'options');
  const buttons = texts.map((text, index) =>
    button(text, () => {
      buttons.forEach((each, i) => each.classList.toggle('picked', i === index));
      onPick(index);
    }),
  );
  buttons[chosen].classList.add('picked');
  made.append(...buttons);
  return made;
}
