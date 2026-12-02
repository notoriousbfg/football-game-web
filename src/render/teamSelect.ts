import { CLUB_IDS, LEAGUES, overallOf, squadOf, type ClubId, type League } from '../sim/attributes';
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
 * Shows the clubs to pick from, one block per league. Click one, or move
 * with the arrow keys and press Enter. Details of the highlighted club are
 * shown underneath. The screen hides itself once the choice is made.
 */
function chooseClub(heading: string, clubs: ClubId[]): Promise<ClubId> {
  const root = document.getElementById('team-select')!;
  const list = document.getElementById('team-select-clubs')!;
  const detail = document.getElementById('team-select-detail')!;
  document.getElementById('team-select-heading')!.textContent = heading;
  let highlighted = 0;

  return new Promise((resolve) => {
    const cards = clubs.map((club, index) => {
      const card = clubCard(club);
      card.addEventListener('click', () => choose(club));
      card.addEventListener('mouseenter', () => highlight(index));
      return card;
    });

    // One titled block of cards for each league.
    const blocks = (Object.keys(LEAGUES) as League[]).map((league) => {
      const block = document.createElement('section');
      const title = document.createElement('h2');
      title.textContent = LEAGUES[league];
      const grid = document.createElement('div');
      grid.className = 'clubs';
      grid.append(...cards.filter((_, index) => squadOf(clubs[index]).league === league));
      block.append(title, grid);
      return block;
    });
    list.replaceChildren(...blocks);

    const highlight = (index: number) => {
      highlighted = index;
      cards.forEach((card, i) => card.classList.toggle('picked', i === highlighted));
      cards[highlighted].scrollIntoView({ block: 'nearest' });
      detail.textContent = describe(clubs[highlighted]);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.repeat && !(event.code in ARROWS)) return;
      const arrow = ARROWS[event.code];
      if (arrow) {
        event.preventDefault();
        highlight(neighbour(cards, highlighted, arrow.x, arrow.y));
      }
      if (event.code === 'Enter' || event.code === 'Space') choose(clubs[highlighted]);
    };

    const choose = (club: ClubId) => {
      window.removeEventListener('keydown', onKey);
      root.hidden = true;
      resolve(club);
    };

    window.addEventListener('keydown', onKey);
    root.hidden = false;
    highlight(0);
  });
}

/** Which way each arrow key moves the highlight on screen. */
const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/**
 * The card you reach by moving from card `from` in a direction: the nearest
 * one that lies that way on screen. This works however many cards fit on a
 * row, and across the gap between the leagues. Stays put at an edge.
 */
function neighbour(cards: HTMLElement[], from: number, x: number, y: number): number {
  const centreOf = (card: HTMLElement) => {
    const box = card.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const start = centreOf(cards[from]);

  let best = from;
  let bestDistance = Infinity;
  cards.forEach((card, index) => {
    const centre = centreOf(card);
    const along = (centre.x - start.x) * x + (centre.y - start.y) * y;
    const sideways = Math.abs((centre.x - start.x) * y) + Math.abs((centre.y - start.y) * x);
    // It must be in that direction, and more that way than off to the side.
    if (along <= 1 || sideways > along) return;
    const distance = along + sideways * 2;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** The average rating of a club's starting eleven. */
function ratingOf(club: ClubId): number {
  const ratings = squadOf(club).players.map((player) => overallOf(player.attributes));
  return Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length);
}

/** One club's button: a swatch of its shirt, its name and its rating. */
function clubCard(club: ClubId): HTMLElement {
  const squad = squadOf(club);
  const kit = KITS[club].outfield;

  const card = document.createElement('button');
  card.tabIndex = -1;

  // Stripes if the kit has them.
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.background = kit.stripes
    ? `repeating-linear-gradient(90deg, ${kit.shirt} 0 8px, ${kit.stripes} 8px 16px)`
    : kit.shirt;
  swatch.style.borderBottomColor = kit.shorts;

  card.append(swatch, line('name', squad.name.toUpperCase()), line('rating', String(ratingOf(club))));
  return card;
}

/** The line under the cards about the highlighted club: formation and star players. */
function describe(club: ClubId): string {
  const squad = squadOf(club);
  const stars = squad.players.filter((player) => player.star).map((player) => player.name.toUpperCase());
  return `${squad.name.toUpperCase()} \u00b7 ${squad.formation.split('').join('-')} \u00b7 \u2605 ${stars.join(', ')}`;
}

function line(className: string, text: string): HTMLElement {
  const made = document.createElement('span');
  made.className = className;
  made.textContent = text;
  return made;
}
