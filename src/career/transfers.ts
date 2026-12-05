import { CAREER } from '../config';
import { lerp } from '../core/math';
import { overallOf } from '../sim/attributes';
import { groupOf, makePlayer, pick, valueOf } from './players';
import type { Career, CareerPlayer } from './types';

/**
 * Buying and selling players.
 *
 * The market is a list of players any club could sign. You sell a player
 * for what he is worth and buy one for a little more than he is worth, so
 * the way to afford better players is to make the ones you have more
 * valuable (train them and play them), then sell.
 */

/** The positions players on the market play in. */
const POSITIONS = ['GK', 'LB', 'RB', 'CB', 'CB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST'];

/** A fresh market, for the start of a career. */
export function makeMarket(): CareerPlayer[] {
  return Array.from({ length: CAREER.marketSize }, makeMarketPlayer);
}

function makeMarketPlayer(): CareerPlayer {
  const [worst, best] = CAREER.marketRating;
  const [youngest, oldest] = CAREER.ages;
  return makePlayer({
    position: pick(POSITIONS),
    number: 0,
    // Squaring the roll makes good players rarer than ordinary ones.
    rating: Math.round(lerp(worst, best, Math.random() ** 2)),
    age: Math.round(lerp(youngest, oldest, (Math.random() + Math.random()) / 2)),
  });
}

/** After each round a few players leave the market (signed elsewhere) and new ones arrive. */
export function refreshMarket(career: Career): void {
  for (let i = 0; i < CAREER.marketTurnover; i++) {
    career.market.splice(Math.floor(Math.random() * career.market.length), 1);
    career.market.push(makeMarketPlayer());
  }
}

/** What it costs you to sign a player from the market. */
export function priceOf(player: CareerPlayer): number {
  return Math.round(valueOf(player) * CAREER.buyingCosts);
}

/** Why you can't sign this player, in words for the screen; or null if you can. */
export function whyNotBuy(career: Career, player: CareerPlayer): string | null {
  if (career.clubs[career.you].squad.length >= CAREER.largestSquad) return 'YOUR SQUAD IS FULL';
  if (priceOf(player) > career.money) return 'YOU CANNOT AFFORD HIM';
  return null;
}

/** Signs a player from the market. He joins your substitutes, in the lowest shirt number going spare. */
export function buy(career: Career, player: CareerPlayer): void {
  if (whyNotBuy(career, player)) return;
  const { squad } = career.clubs[career.you];

  career.money -= priceOf(player);
  career.market.splice(career.market.indexOf(player), 1);
  let number = 1;
  while (squad.some((other) => other.number === number)) number++;
  player.number = number;
  player.seasonStart = overallOf(player.attributes);
  squad.push(player);
}

/** Why you can't sell this player, in words for the screen; or null if you can. */
export function whyNotSell(career: Career, player: CareerPlayer): string | null {
  const { squad } = career.clubs[career.you];
  if (squad.length <= CAREER.smallestSquad) return 'YOUR SQUAD IS TOO SMALL';
  const keepers = squad.filter((other) => other.position === 'GK');
  if (player.position === 'GK' && keepers.length === 1) return 'HE IS YOUR ONLY GOALKEEPER';
  return null;
}

/**
 * Sells one of your players for what he is worth. If he was in the starting
 * eleven, a substitute steps into his place: one who plays the same kind of
 * position if there is one, otherwise your best outfield substitute.
 */
export function sell(career: Career, player: CareerPlayer): void {
  if (whyNotSell(career, player)) return;
  const { squad } = career.clubs[career.you];
  const place = squad.indexOf(player);
  career.money += valueOf(player);

  if (place >= 11) {
    squad.splice(place, 1);
    return;
  }
  const bench = squad.slice(11);
  const byRating = (a: CareerPlayer, b: CareerPlayer) => overallOf(b.attributes) - overallOf(a.attributes);
  const sameKind = bench.filter((sub) => groupOf(sub.position) === groupOf(player.position)).sort(byRating);
  const outfield = bench.filter((sub) => sub.position !== 'GK').sort(byRating);
  const standIn = sameKind[0] ?? outfield[0] ?? bench[0];

  squad.splice(squad.indexOf(standIn), 1);
  squad[place] = standIn;
}
