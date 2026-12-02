import { CLUB_IDS, overallOf, squadOf, type ClubId } from '../sim/attributes';
import { KITS } from './palette';

/**
 * The first screen: pick the club to play as. Click a club, or choose with
 * the left and right arrows and press Enter. The returned promise settles
 * once the choice is made, and the screen removes itself.
 */
export function chooseClub(): Promise<ClubId> {
  const root = document.getElementById('team-select')!;
  const list = document.getElementById('team-select-clubs')!;
  let highlighted = 0;

  return new Promise((resolve) => {
    const cards = CLUB_IDS.map((club, index) => {
      const card = clubCard(club);
      card.addEventListener('click', () => choose(club));
      card.addEventListener('mouseenter', () => highlight(index));
      return card;
    });
    list.replaceChildren(...cards);

    const highlight = (index: number) => {
      highlighted = (index + cards.length) % cards.length;
      cards.forEach((card, i) => card.classList.toggle('picked', i === highlighted));
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'ArrowLeft') highlight(highlighted - 1);
      if (event.code === 'ArrowRight') highlight(highlighted + 1);
      if (event.code === 'Enter' || event.code === 'Space') choose(CLUB_IDS[highlighted]);
    };

    const choose = (club: ClubId) => {
      window.removeEventListener('keydown', onKey);
      root.hidden = true;
      resolve(club);
    };

    window.addEventListener('keydown', onKey);
    highlight(0);
    root.hidden = false;
  });
}

/** One club's button: colours, name, formation, average rating and star players. */
function clubCard(club: ClubId): HTMLElement {
  const squad = squadOf(club);
  const kit = KITS[club].outfield;

  const ratings = squad.players.map((player) => overallOf(player.attributes));
  const average = Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length);
  const stars = squad.players.filter((player) => player.star).map((player) => player.name.toUpperCase());

  const card = document.createElement('button');
  card.tabIndex = -1;

  // A swatch of the shirt: stripes if the kit has them.
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.background = kit.stripes
    ? `repeating-linear-gradient(90deg, ${kit.shirt} 0 14px, ${kit.stripes} 14px 28px)`
    : kit.shirt;

  card.append(
    swatch,
    line('name', squad.name.toUpperCase()),
    line('', `${squad.formation.split('').join('-')} · RATING ${average}`),
    line('stars', `★ ${stars.join(', ')}`),
  );
  return card;
}

function line(className: string, text: string): HTMLElement {
  const made = document.createElement('span');
  if (className) made.className = className;
  made.textContent = text;
  return made;
}
