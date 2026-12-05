import { passingOf, shootingOf, type Attributes } from '../sim/attributes';
import { element } from './dom';

/**
 * A player's attributes set out in three groups: the plain ones, then
 * passing and shooting with their parts. Used on the line-up screen and in
 * the career.
 *
 * Give a second player's attributes as `against` for a side-by-side
 * comparison: each line then shows both scores, the first player's on the
 * left, with the higher one in green and the lower in red.
 */
export function attributeList(a: Attributes, against?: Attributes): HTMLElement {
  const list = element('div', 'scores');
  const theirs = against ? groupsOf(against) : null;

  groupsOf(a).forEach((lines, groupIndex) => {
    const group = element('div');
    lines.forEach(([label, score, part], lineIndex) => {
      const line = element('div', part ? 'score part' : 'score');
      line.append(element('span', '', label));
      if (theirs) {
        const other = theirs[groupIndex][lineIndex][1];
        line.append(compared(score, other), compared(other, score));
      } else {
        line.append(element('span', '', String(score)));
      }
      group.append(line);
    });
    list.append(group);
  });
  return list;
}

/** A score, coloured by how it stands against the one beside it. */
export function compared(score: number, other: number): HTMLElement {
  return element('span', score > other ? 'better' : score < other ? 'worse' : '', String(score));
}

/** Label, score, and whether it is one part of the attribute above it. */
type Line = [label: string, score: number, part?: boolean];

function groupsOf(a: Attributes): Line[][] {
  return [
    [
      ['SPEED', a.speed],
      ['PHYSICAL', a.physical],
      ['TACKLING', a.tackling],
      ['INTERCEPTIONS', a.interceptions],
      ['DRIBBLING', a.dribbling],
      ['VISION', a.vision],
    ],
    [
      ['PASSING', passingOf(a)],
      ['accuracy', a.passing.accuracy, true],
      ['power', a.passing.power, true],
      ['long', a.passing.long, true],
      ['crossing', a.passing.crossing, true],
    ],
    [
      ['SHOOTING', shootingOf(a)],
      ['accuracy', a.shooting.accuracy, true],
      ['power', a.shooting.power, true],
      ['curve', a.shooting.curve, true],
    ],
  ];
}
