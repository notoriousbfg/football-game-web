import { CLUB_IDS, overallOf, squadOf, type ClubId } from '../sim/attributes';
import { KITS } from './palette';

/** Who is playing: the club you control and the club you face. */
export interface Fixture {
  you: ClubId;
  opponent: ClubId;
}

/**
 * The first screens: pick the club to play as, then the club to play
 * against. The returned promise settles once both are chosen.
 */
export async function chooseFixture(): Promise<Fixture> {
  const you = await chooseClub('CHOOSE YOUR TEAM', CLUB_IDS);
  const others = CLUB_IDS.filter((club) => club !== you);
  const opponent = await chooseClub('CHOOSE YOUR OPPONENT', others);
  return { you, opponent };
}

/**
 * Shows the clubs to pick from under a heading. Click one, or choose with
 * the left and right arrows and press Enter. The screen hides itself once
 * the choice is made.
 */
function chooseClub(heading: string, clubs: ClubId[]): Promise<ClubId> {
  const root = document.getElementById('team-select')!;
  const list = document.getElementById('team-select-clubs')!;
  document.getElementById('team-select-heading')!.textContent = heading;
  let highlighted = 0;

  return new Promise((resolve) => {
    const cards = clubs.map((club, index) => {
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
      if (event.repeat) return;
      if (event.code === 'ArrowLeft') highlight(highlighted - 1);
      if (event.code === 'ArrowRight') highlight(highlighted + 1);
      if (event.code === 'Enter' || event.code === 'Space') choose(clubs[highlighted]);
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
