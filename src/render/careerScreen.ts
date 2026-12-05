import { CAREER } from '../config';
import { learningRateOf, TRAINING } from '../career/development';
import { valueOf } from '../career/players';
import { canSkip, otherDivision, outcomeOf, ratingOf, tableOf, yourNextFixture } from '../career/season';
import type { Career, CareerClub, CareerPlayer, TrainingFocus } from '../career/types';
import { attributeList } from './attributeList';
import { overallOf } from '../sim/attributes';
import { button, element, money, ordinal } from './dom';

/** What the manager can ask for from this screen. main.ts does them, then shows the screen again. */
export interface CareerActions {
  /** Play your next match on the pitch. */
  play(): void;
  /** Skip your next match: it gets a result like everyone else's. */
  skip(): void;
  nextSeason(): void;
  /** Open the transfers screen. */
  transfers(): void;
  /** Something about the career was changed on this screen and needs saving. */
  save(): void;
  /** Back to the home screen. */
  leave(): void;
}


/**
 * The manager's office: the league table, your next match, the last round's
 * results, and your squad with each player's training plan. It is ordinary page elements, styled in
 * index.html to match the match screens.
 */
export class CareerScreen {
  private readonly root = document.getElementById('career')!;
  private readonly head = document.getElementById('career-head')!;
  private readonly table = document.getElementById('career-table')!;
  private readonly next = document.getElementById('career-next')!;
  private readonly results = document.getElementById('career-results')!;
  private readonly squad = document.getElementById('career-squad')!;
  private readonly player = document.getElementById('career-player')!;
  /** The career on show, and the player of yours whose details are open (if any). */
  private career: Career | null = null;
  private picked: CareerPlayer | null = null;

  constructor(private readonly actions: CareerActions) {}

  hide(): void {
    this.root.hidden = true;
  }

  /** Shows the career as it stands now. Call again after anything changes. */
  show(career: Career): void {
    this.career = career;
    const yours = career.clubs[career.you];
    const rows = tableOf(career);
    const place = rows.findIndex((row) => row.club === career.you) + 1;
    const clubValue = yours.squad.reduce((sum, player) => sum + valueOf(player), 0);

    this.head.replaceChildren(
      element('h1', '', yours.name.toUpperCase()),
      element('span', '', `${CAREER.divisions[career.division].name.toUpperCase()} · SEASON ${career.season} · ${ordinal(place)}`),
      element('span', 'value', `SQUAD VALUE ${money(clubValue)} \u00b7 TO SPEND ${money(career.money)}`),
      button('TRANSFERS', () => {
        this.hide();
        this.actions.transfers();
      }),
      button('MENU', () => this.actions.leave()),
    );

    this.showTable(career, rows);
    this.showNext(career, place);
    this.showResults(career);
    this.showSquad(yours);
    this.showPlayer();
    this.root.hidden = false;
  }

  private showTable(career: Career, rows: ReturnType<typeof tableOf>): void {
    const head = tableRow(['', 'CLUB', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'PTS'], 'head');
    const lines = rows.map((row, index) => {
      const place = index + 1;
      const difference = row.goalsFor - row.goalsAgainst;
      const line = tableRow([
        String(place),
        career.clubs[row.club].name.toUpperCase(),
        ...[row.played, row.won, row.drawn, row.lost, row.goalsFor, row.goalsAgainst].map(String),
        difference > 0 ? `+${difference}` : String(difference),
        String(row.points),
      ]);
      if (row.club === career.you) line.classList.add('yours');
      // Places that mean something are marked with a coloured edge.
      const outcome = outcomeOf(career.division, place, rows.length);
      if (outcome !== 'stayed') line.classList.add(outcome);
      return line;
    });
    // The key explains only the marks this division has.
    const { promoted, relegated } = CAREER.divisions[career.division];
    const key = element('p', 'key');
    if (promoted > 0) key.append(element('span', 'promoted', 'PROMOTED'));
    if (relegated > 0) key.append(element('span', 'relegated', 'RELEGATED'));
    this.table.replaceChildren(head, ...lines, key);
  }

  /** Your next match, with the buttons to play or skip it; or the end of the season. */
  private showNext(career: Career, place: number): void {
    const fixture = yourNextFixture(career);
    if (!fixture) {
      this.next.replaceChildren(
        element('h2', '', 'SEASON OVER'),
        element('p', 'big', `YOU FINISHED ${ordinal(place)}`),
        element('p', '', verdictOn(career, place)),
        button(`START SEASON ${career.season + 1}`, () => this.actions.nextSeason(), 'go'),
      );
      return;
    }

    const atHome = fixture.home === career.you;
    const yours = career.clubs[career.you];
    const opponent = career.clubs[atHome ? fixture.away : fixture.home];
    const buttons = element('div', 'buttons');
    // Only so many matches in a row can be skipped: then one has to be played.
    const skipsLeft = CAREER.skipsInARow - career.skipped;
    const skip = button(`SKIP (QUICK RESULT) \u00b7 ${skipsLeft} LEFT`, () => this.actions.skip());
    skip.disabled = !canSkip(career);
    if (skip.disabled) skip.textContent = `PLAY THIS ONE: ${CAREER.skipsInARow} SKIPPED IN A ROW`;
    buttons.append(button('PLAY MATCH', () => this.actions.play(), 'go'), skip);
    this.next.replaceChildren(
      element('h2', '', `MATCH ${career.round + 1} OF ${career.fixtures.length} · ${atHome ? 'HOME' : 'AWAY'}`),
      element('p', 'big', `${yours.short} ${ratingOf(yours)}  V  ${ratingOf(opponent)} ${opponent.short}`),
      element('p', '', `AGAINST ${opponent.name.toUpperCase()} · ${opponent.formation.split('').join('-')}`),
      buttons,
    );
  }

  /** The scores from the round just played. */
  private showResults(career: Career): void {
    if (career.round === 0) {
      this.results.replaceChildren(element('h2', '', 'RESULTS'), element('p', '', 'NO MATCHES PLAYED YET'));
      return;
    }
    const lines = career.fixtures[career.round - 1].map((fixture) => {
      const [homeGoals, awayGoals] = fixture.score!;
      const line = element('div', 'result');
      line.append(
        element('span', 'home', career.clubs[fixture.home].name.toUpperCase()),
        element('span', 'score', `${homeGoals} - ${awayGoals}`),
        element('span', '', career.clubs[fixture.away].name.toUpperCase()),
      );
      if (fixture.home === career.you || fixture.away === career.you) line.classList.add('yours');
      return line;
    });
    this.results.replaceChildren(element('h2', '', `RESULTS · MATCH ${career.round}`), ...lines);
  }

  private showSquad(club: CareerClub): void {
    const head = tableRow(['#', 'POS', 'PLAYER', 'AGE', 'NOW', '+/-', 'MAX', 'VALUE', 'TRAINING'], 'head');
    const line = (player: CareerPlayer) => {
      const rating = overallOf(player.attributes);
      const gained = rating - player.seasonStart;
      const made = tableRow([
        String(player.number),
        player.position,
        `${player.name.toUpperCase()}${player.star ? ' \u2605' : ''}`,
        String(player.age),
        String(rating),
        gained > 0 ? `+${gained}` : gained < 0 ? String(gained) : '',
        String(player.potential),
        money(valueOf(player)),
        TRAINING[player.training].label,
      ]);
      // The +/- cell: green for a player who has improved this season, red for one who has gone back.
      made.children[5].className = gained > 0 ? 'better' : 'worse';
      if (player.known) made.classList.add('known');
      if (player === this.picked) made.classList.add('picked');
      made.addEventListener('click', () => {
        this.picked = player === this.picked ? null : player;
        this.showSquad(club);
        this.showPlayer();
      });
      return made;
    };
    this.squad.replaceChildren(
      element('h2', '', 'YOUR SQUAD \u00b7 CLICK A PLAYER FOR DETAILS AND TRAINING'),
      head,
      ...club.squad.slice(0, 11).map(line),
      element('h2', '', 'SUBSTITUTES'),
      ...club.squad.slice(11).map(line),
      element('p', 'key', 'A YELLOW NAME IS A REAL PLAYER. PICK YOUR TEAM ON THE LINE-UP SCREEN BEFORE KICK-OFF: IT IS KEPT FOR THE NEXT MATCH.'),
    );
  }

  /**
   * The picked player's attributes and training plan, shown in place of the
   * league table. Training is where their improvement goes: each plan works on
   * the attributes listed beside it.
   */
  private showPlayer(): void {
    const { picked, career } = this;
    this.player.hidden = picked === null;
    this.table.hidden = picked !== null;
    if (!picked || !career) return;

    const rating = overallOf(picked.attributes);
    const room = picked.potential - rating;
    const plans = element('div', 'plans');
    for (const focus of Object.keys(TRAINING) as TrainingFocus[]) {
      const plan = button(TRAINING[focus].label, () => {
        picked.training = focus;
        this.actions.save();
        this.showSquad(career.clubs[career.you]);
        this.showPlayer();
      });
      if (focus === picked.training) plan.classList.add('picked');
      plans.append(plan);
    }

    this.player.replaceChildren(
      element('h1', '', `${picked.number}  ${picked.name.toUpperCase()}${picked.star ? ' \u2605' : ''}`),
      element('p', '', `${picked.position} \u00b7 AGE ${picked.age} \u00b7 WORTH ${money(valueOf(picked))}`),
      element('p', '', `RATED ${rating} NOW, ${picked.potential} AT MOST \u00b7 ${outlookFor(picked.age, room)}`),
      attributeList(picked.attributes),
      element('h2', '', `TRAINING \u00b7 WORKS ON ${TRAINING[picked.training].works.join(', ').toUpperCase()}`),
      plans,
      button('BACK TO THE TABLE', () => {
        this.picked = null;
        this.showSquad(career.clubs[career.you]);
        this.showPlayer();
      }, 'back'),
    );
  }
}

/** A line on what to expect of a player from here. */
function outlookFor(age: number, room: number): string {
  if (age > CAREER.declineFrom) return 'PAST HIS PEAK: LOSING PACE AND STAMINA';
  if (room <= 0) return 'AS GOOD AS HE WILL GET';
  const quick = learningRateOf(age) > CAREER.pointsPerRound / 2;
  return `${quick ? 'LEARNS QUICKLY' : 'LEARNS SLOWLY'}, AND FASTER WHEN HE PLAYS`;
}

/** One line of a table: a cell for each text. */
function tableRow(cells: string[], className = ''): HTMLElement {
  const row = element('div', `row ${className}`);
  row.append(...cells.map((text) => element('span', '', text)));
  return row;
}

function verdictOn(career: Career, place: number): string {
  const outcome = outcomeOf(career.division, place, career.clubs.length);
  const other = CAREER.divisions[otherDivision(career.division)].name.toUpperCase();
  if (outcome === 'promoted') return `${place === 1 ? 'CHAMPIONS! ' : ''}PROMOTED TO ${other}!`;
  if (outcome === 'relegated') return `RELEGATED TO ${other}.`;
  return place === 1 ? 'CHAMPIONS!' : 'MID-TABLE.';
}
