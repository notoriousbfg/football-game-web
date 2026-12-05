import { CAREER } from '../config';
import { groupOf, valueOf } from '../career/players';
import { buy, priceOf, sell, whyNotBuy, whyNotSell } from '../career/transfers';
import type { Career, CareerPlayer } from '../career/types';
import { overallOf, passingOf, shootingOf } from '../sim/attributes';
import { attributeList } from './attributeList';
import { button, element, money } from './dom';

/** What this screen asks of main.ts. */
export interface TransferActions {
  /** A player was bought or sold: the career needs saving. */
  save(): void;
  /** Back to the manager's office. */
  back(): void;
}

type Tab = 'team' | 'market';

/** The attribute columns of both lists: heading and how to get the score. */
const COLUMNS: [string, (player: CareerPlayer) => number][] = [
  ['SPD', (p) => p.attributes.speed],
  ['PHY', (p) => p.attributes.physical],
  ['PAS', (p) => passingOf(p.attributes)],
  ['SHO', (p) => shootingOf(p.attributes)],
  ['TAC', (p) => p.attributes.tackling],
  ['INT', (p) => p.attributes.interceptions],
  ['DRI', (p) => p.attributes.dribbling],
  ['VIS', (p) => p.attributes.vision],
];

/**
 * The transfers screen, with two tabs: your team, where players can be
 * sold, and the market, where they can be bought.
 *
 * Point at a player to see every attribute. On the market tab he is shown
 * against your own best player in the same kind of position, with the
 * better score on each line in green and the worse in red.
 *
 * Buying and selling can't be undone, so each takes two clicks: the button
 * asks you to confirm.
 */
export class TransfersScreen {
  private readonly root = document.getElementById('transfers')!;
  private readonly head = document.getElementById('transfers-head')!;
  private readonly tabs = document.getElementById('transfers-tabs')!;
  private readonly list = document.getElementById('transfers-list')!;
  private readonly detail = document.getElementById('transfers-detail')!;
  private tab: Tab = 'team';
  /** The player whose button has been clicked once and is waiting for the second click. */
  private confirming: CareerPlayer | null = null;

  constructor(private readonly actions: TransferActions) {}

  /** Shows the screen as the career stands now. */
  show(career: Career): void {
    const { squad } = career.clubs[career.you];
    const squadValue = squad.reduce((sum, player) => sum + valueOf(player), 0);

    this.head.replaceChildren(
      element('h1', '', 'TRANSFERS'),
      element('span', 'value', `TO SPEND ${money(career.money)}`),
      element('span', '', `SQUAD VALUE ${money(squadValue)}`),
      element('span', '', `${squad.length} PLAYERS (${CAREER.smallestSquad} TO ${CAREER.largestSquad} ALLOWED)`),
      button('BACK TO THE OFFICE', () => {
        this.root.hidden = true;
        this.actions.back();
      }),
    );

    const tab = (which: Tab, text: string) => {
      const made = button(text, () => {
        this.tab = which;
        this.confirming = null;
        this.show(career);
      });
      if (which === this.tab) made.classList.add('picked');
      return made;
    };
    this.tabs.replaceChildren(
      tab('team', `YOUR TEAM (${squad.length})`),
      tab('market', `MARKET (${career.market.length})`),
    );

    if (this.tab === 'team') this.showTeam(career);
    else this.showMarket(career);
    this.showDetail(career, null);
    this.root.hidden = false;
  }

  /** Your players, in squad order, each with a button to sell him. */
  private showTeam(career: Career): void {
    const { squad } = career.clubs[career.you];
    const rows = squad.map((player, place) => {
      const row = this.row(career, player, valueOf(player));
      if (place === 11) row.classList.add('first-sub');
      row.append(
        this.dealButton(career, player, 'SELL', whyNotSell(career, player), () => sell(career, player)),
      );
      return row;
    });
    this.list.replaceChildren(this.headings('VALUE'), ...rows);
  }

  /** The players for sale, dearest first, each with a button to buy him. */
  private showMarket(career: Career): void {
    const forSale = [...career.market].sort((a, b) => priceOf(b) - priceOf(a));
    const rows = forSale.map((player) => {
      const row = this.row(career, player, priceOf(player));
      row.append(this.dealButton(career, player, 'BUY', whyNotBuy(career, player), () => buy(career, player)));
      return row;
    });
    this.list.replaceChildren(this.headings('PRICE'), ...rows);
  }

  private headings(amount: string): HTMLElement {
    const row = element('div', 'row head');
    for (const text of ['POS', 'PLAYER', 'AGE', 'NOW', 'MAX', ...COLUMNS.map(([heading]) => heading), amount, '']) {
      row.append(element('span', '', text));
    }
    return row;
  }

  /** One player's line, without its button. Pointing at it shows him in the detail panel. */
  private row(career: Career, player: CareerPlayer, amount: number): HTMLElement {
    const row = element('div', player.known ? 'row known' : 'row');
    row.append(
      element('span', '', player.position),
      element('span', '', `${player.name.toUpperCase()}${player.star ? ' ★' : ''}`),
      element('span', '', String(player.age)),
      element('span', '', String(overallOf(player.attributes))),
      element('span', '', String(player.potential)),
      ...COLUMNS.map(([, score]) => element('span', 'attribute', String(score(player)))),
      element('span', 'amount', money(amount)),
    );
    row.addEventListener('mouseenter', () => this.showDetail(career, player));
    return row;
  }

  /**
   * A BUY or SELL button. If the deal isn't allowed it is greyed out and
   * says why when pointed at. Otherwise the first click asks for
   * confirmation and the second does the deal.
   */
  private dealButton(
    career: Career,
    player: CareerPlayer,
    text: string,
    whyNot: string | null,
    deal: () => void,
  ): HTMLElement {
    const confirming = this.confirming === player;
    const made = button(confirming ? 'SURE?' : text, () => {
      if (confirming) {
        deal();
        this.confirming = null;
        this.actions.save();
      } else {
        this.confirming = player;
      }
      this.show(career);
    });
    if (confirming) made.classList.add('go');
    if (whyNot) {
      made.disabled = true;
      made.title = whyNot;
    }
    return made;
  }

  /** Every attribute of the player being pointed at. */
  private showDetail(career: Career, player: CareerPlayer | null): void {
    if (!player) {
      const hint =
        this.tab === 'team'
          ? 'YOU SELL A PLAYER FOR HIS VALUE. A PLAYER BECOMES WORTH MORE AS HE IMPROVES, AND LESS AS HE AGES. IF YOU SELL A STARTER, A SUBSTITUTE TAKES HIS PLACE.'
          : `SIGNING A PLAYER COSTS HIS VALUE AND ${Math.round((CAREER.buyingCosts - 1) * 100)}% ON TOP. A FEW PLAYERS LEAVE THE MARKET AND NEW ONES ARRIVE AFTER EVERY MATCH.`;
      this.detail.replaceChildren(
        element('h2', '', 'POINT AT A PLAYER TO SEE HIM IN FULL'),
        element('p', '', hint),
      );
      return;
    }

    const heading = element('h1', '', `${player.name.toUpperCase()}${player.star ? ' ★' : ''}`);
    const summary = element(
      'p',
      '',
      `${player.position} · AGE ${player.age} · RATED ${overallOf(player.attributes)} NOW, ${player.potential} AT MOST`,
    );
    const yours = this.tab === 'market' ? bestOfYours(career, player.position) : null;
    if (!yours) {
      this.detail.replaceChildren(heading, summary, attributeList(player.attributes));
      return;
    }
    this.detail.replaceChildren(
      heading,
      summary,
      element('h2', '', `AGAINST YOUR ${yours.position}, ${yours.name.toUpperCase()} (LEFT: ${player.name.toUpperCase()})`),
      attributeList(player.attributes, yours.attributes),
    );
  }
}

/** Your best player in the same kind of position, to measure a signing against. */
function bestOfYours(career: Career, position: string): CareerPlayer | null {
  const sameKind = career.clubs[career.you].squad.filter((player) => groupOf(player.position) === groupOf(position));
  sameKind.sort((a, b) => overallOf(b.attributes) - overallOf(a.attributes));
  return sameKind[0] ?? null;
}
