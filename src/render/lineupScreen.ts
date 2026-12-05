import { overallOf, passingOf, shootingOf, type SquadPlayer } from '../sim/attributes';
import { attributeList, compared } from './attributeList';
import { FORMATIONS, type FormationName } from '../sim/formations';
import { changeFormation, isBeforeKickOff, substitute, swapPlaces } from '../sim/lineup';
import { KITS } from './palette';
import { USER_TEAM, type Player, type World } from '../sim/types';

/** What can be picked on the screen: someone on the pitch, or a substitute. */
type Pick = { on: 'pitch'; player: Player } | { on: 'bench'; profile: SquadPlayer };

/** Columns of the substitutes table: heading and how to get the score. */
const COLUMNS: [string, (profile: SquadPlayer) => number][] = [
  ['OVR', (p) => overallOf(p.attributes)],
  ['SPD', (p) => p.attributes.speed],
  ['PHY', (p) => p.attributes.physical],
  ['PAS', (p) => passingOf(p.attributes)],
  ['SHO', (p) => shootingOf(p.attributes)],
  ['TAC', (p) => p.attributes.tackling],
  ['INT', (p) => p.attributes.interceptions],
  ['DRI', (p) => p.attributes.dribbling],
  ['VIS', (p) => p.attributes.vision],
];

/** How formation names are written on the buttons: '4213' becomes '4-2-1-3'. */
function formationLabel(name: string): string {
  return name.split('').join('-');
}

/**
 * The line-up screen: your team laid out in its formation, the substitutes
 * and their attributes, and buttons to change formation.
 *
 * Click one player and then another to swap them. Two players on the pitch
 * trade places; a player on the pitch and a substitute is a substitution.
 *
 * Like the HUD it is ordinary HTML, styled in index.html. It is redrawn
 * from scratch after every click, which is simple and plenty fast enough
 * for a screen that only changes when you click.
 */
export class LineupScreen {
  private readonly root = document.getElementById('lineup')!;
  private readonly title = document.getElementById('lineup-title')!;
  private readonly subs = document.getElementById('lineup-subs')!;
  private readonly formations = document.getElementById('lineup-formations')!;
  private readonly pitch = document.getElementById('lineup-pitch')!;
  private readonly bench = document.getElementById('lineup-bench')!;
  private readonly detail = document.getElementById('lineup-detail')!;
  private readonly close = document.getElementById('lineup-close')!;
  private picked: Pick | null = null;

  constructor(private readonly world: World) {
    const opener = document.getElementById('lineup-button')!;
    opener.addEventListener('click', () => {
      this.toggle();
      // Give the keyboard back to the game, or Space would press the button again.
      opener.blur();
    });
    this.close.addEventListener('click', () => this.toggle());
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
    // The mouse pointer is needed here, even in fullscreen (see index.html).
    document.body.classList.toggle('lineup-open', this.isOpen);
    this.picked = null;
    if (this.isOpen) this.draw();
  }

  private draw(): void {
    const { world } = this;
    const state = world.teams[USER_TEAM];

    this.title.textContent = state.name.toUpperCase();
    // Before kick-off you are picking the team, which costs nothing.
    const picking = isBeforeKickOff(world);
    this.subs.textContent = picking ? 'PICK YOUR TEAM' : `SUBSTITUTIONS LEFT ${state.subsLeft}`;
    this.close.textContent = picking ? 'START MATCH (L)' : 'BACK TO MATCH (L)';
    this.close.classList.toggle('start', picking);

    this.formations.replaceChildren(
      ...Object.keys(FORMATIONS).map((name) => {
        const button = element('button', name === state.formationName ? 'chosen' : '', formationLabel(name));
        button.addEventListener('click', () => {
          changeFormation(world, USER_TEAM, name as FormationName);
          this.draw();
        });
        return button;
      }),
    );

    this.pitch.replaceChildren(
      ...world.players.filter((player) => player.team === USER_TEAM).map((player) => this.pitchChip(player)),
    );

    this.bench.replaceChildren(
      this.benchHeader(),
      ...state.bench.map((profile) => this.benchRow(profile, false)),
      ...state.subbedOff.map((profile) => this.benchRow(profile, true)),
    );

    this.showDetail(this.picked);
  }

  /** One player on the pitch diagram, placed by their slot in the formation. */
  private pitchChip(player: Player): HTMLElement {
    const { slot } = player;
    // The diagram has the team attacking up the screen, so the far touchline (+side) is on the left.
    const left = slot ? 50 - slot.side * 40 : 50;
    const top = slot ? 80 - slot.depth * 68 : 93;

    const fitness = Math.round(player.fitness * 100);
    const kit = KITS[this.world.teams[USER_TEAM].club].outfield;
    const shirt = element('span', 'shirt', String(player.number));
    shirt.style.background = kit.shirt;
    shirt.style.color = kit.number;

    const chip = element('button', 'chip');
    chip.style.left = `${left}%`;
    chip.style.top = `${top}%`;
    chip.append(
      shirt,
      element('span', 'name', `${player.name.toUpperCase()}${player.star ? ' ★' : ''}`),
      element('span', 'line', `${slot ? slot.name : 'GK'} · ${player.overall}`),
      element('span', fitness < 60 ? 'line tired' : 'line', `FIT ${fitness}%`),
    );
    this.makePickable(chip, { on: 'pitch', player });
    return chip;
  }

  private benchHeader(): HTMLElement {
    const row = element('div', 'row head');
    row.append(element('span', '', 'POS'), element('span', '', '#'), element('span', 'wide', 'SUBSTITUTE'));
    for (const [heading] of COLUMNS) row.append(element('span', '', heading));
    return row;
  }

  /** One line of the substitutes table. Players already taken off are listed greyed out. */
  private benchRow(profile: SquadPlayer, gone: boolean): HTMLElement {
    const row = element(gone ? 'div' : 'button', gone ? 'row gone' : 'row');
    const name = `${profile.name.toUpperCase()}${profile.star ? ' ★' : ''}${gone ? ' (OFF)' : ''}`;
    row.append(
      element('span', '', profile.position),
      element('span', '', String(profile.number)),
      element('span', 'wide', name),
    );
    for (const [, score] of COLUMNS) row.append(element('span', '', String(score(profile))));
    if (!gone) this.makePickable(row, { on: 'bench', profile });
    return row;
  }

  /**
   * Hovering shows a player's full attributes, or, once someone is picked,
   * compares the picked player with this one. Clicking picks them.
   */
  private makePickable(target: HTMLElement, pick: Pick): void {
    if (this.picked && samePick(this.picked, pick)) target.classList.add('picked');
    target.addEventListener('mouseenter', () => {
      const comparing = this.picked !== null && !samePick(this.picked, pick);
      if (comparing) this.showDetail(this.picked, pick);
      else this.showDetail(pick);
    });
    target.addEventListener('mouseleave', () => this.showDetail(this.picked));
    target.addEventListener('click', () => this.choose(pick));
  }

  /** A click: the first picks a player, the second swaps them with the first. */
  private choose(pick: Pick): void {
    const first = this.picked;

    if (!first) {
      this.picked = pick;
    } else if (samePick(first, pick)) {
      this.picked = null;
    } else if (first.on === 'pitch' && pick.on === 'pitch') {
      // Trade places. If one of them is the keeper that isn't allowed, so just pick the new one.
      this.picked = swapPlaces(first.player, pick.player) ? null : pick;
    } else if (first.on === 'bench' && pick.on === 'bench') {
      this.picked = pick;
    } else {
      const off = first.on === 'pitch' ? first.player : (pick as { player: Player }).player;
      const on = first.on === 'bench' ? first.profile : (pick as { profile: SquadPlayer }).profile;
      substitute(this.world, off, on);
      this.picked = null;
    }
    this.draw();
  }

  /**
   * The panel listing every attribute of one player, sub-attributes included.
   * With a second player (`against`) it compares the two side by side: the
   * first on the left, and on each line the better score in green and the
   * worse in red.
   */
  private showDetail(pick: Pick | null, against: Pick | null = null): void {
    if (!pick) {
      this.detail.replaceChildren(
        element('p', 'hint', 'Click a player, then another, to swap them. With one picked, point at another to compare the two.'),
        element('p', 'hint', 'Two on the pitch trade places. One on the pitch and a substitute swaps them: during the match that is a substitution, and the new player comes on fresh.'),
      );
      return;
    }

    const one = describe(pick);
    if (!against) {
      this.detail.replaceChildren(
        element('h3', '', one.heading),
        element('p', 'summary', `${one.profile.position} · OVERALL ${one.overall} · FIT ${one.fitness}%`),
        attributeList(one.profile.attributes),
      );
      return;
    }

    const other = describe(against);
    const heading = element('h3', 'versus');
    heading.append(element('span', '', one.heading), element('span', 'v', 'V'), element('span', '', other.heading));
    // The same line for each of them, so the numbers sit under their names.
    const summary = element('p', 'summary versus');
    const summaryOf = (mine: typeof one, theirs: typeof one) => {
      const made = element('span', '');
      made.append(
        `${mine.profile.position} · OVERALL `,
        compared(mine.overall, theirs.overall),
        ' · FIT ',
        compared(mine.fitness, theirs.fitness),
        '%',
      );
      return made;
    };
    summary.append(summaryOf(one, other), element('span', 'v'), summaryOf(other, one));
    this.detail.replaceChildren(
      heading,
      summary,
      attributeList(one.profile.attributes, other.profile.attributes),
      element('p', 'hint', `On each line the left score is ${one.profile.name}'s and the right is ${other.profile.name}'s.`),
    );
  }
}

/** What the detail panel says about a pick. Substitutes are always fresh. */
function describe(pick: Pick): { profile: SquadPlayer; heading: string; overall: number; fitness: number } {
  const profile = pick.on === 'pitch' ? pick.player.profile : pick.profile;
  return {
    profile,
    heading: `${profile.number}  ${profile.name.toUpperCase()}${profile.star ? ' \u2605' : ''}`,
    overall: overallOf(profile.attributes),
    fitness: pick.on === 'pitch' ? Math.round(pick.player.fitness * 100) : 100,
  };
}

function samePick(a: Pick, b: Pick): boolean {
  if (a.on === 'pitch') return b.on === 'pitch' && a.player === b.player;
  return b.on === 'bench' && a.profile === b.profile;
}

/** Creates an HTML element with a class and some text. */
function element(tag: string, className: string, text = ''): HTMLElement {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  // Keep the keyboard with the game: a focused button would be pressed by Space.
  if (tag === 'button') made.tabIndex = -1;
  return made;
}
