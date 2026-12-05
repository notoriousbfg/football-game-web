import { CAREER } from '../config';
import { overallOf } from '../sim/attributes';
import { makeClubs } from './newCareer';
import { makeMarket } from './transfers';
import type { Career } from './types';

/**
 * Saving and loading the career.
 *
 * For now it is kept in the browser's localStorage: a small store of text
 * that each website gets on your device and that survives closing the page.
 * It never leaves this device, so a career can't yet be picked up on
 * another one. This is the only file in this folder that needs a browser;
 * when careers move to a server, only this file changes.
 */

const KEY = 'football.career';
const VERSION = 4;

export function saveCareer(career: Career): void {
  localStorage.setItem(KEY, JSON.stringify(career));
}

/** The saved career, or null if there isn't one (or it is from a version this game can't read). */
export function loadCareer(): Career | null {
  try {
    const saved = localStorage.getItem(KEY);
    if (!saved) return null;
    const career = JSON.parse(saved) as Career;
    bringUpToDate(career);
    return career.version === VERSION ? career : null;
  } catch {
    // Storage switched off, or the text isn't a career: carry on as if there were none.
    return null;
  }
}

/**
 * Saves written by an older version of the game are missing whatever has
 * been added to a career since. This fills those gaps in, so that a career
 * in progress carries on.
 */
function bringUpToDate(career: Career): void {
  // Version 2 added training: each player's plan, progress and rating at the start of the season.
  if ((career.version as number) === 1) {
    for (const club of career.clubs) {
      for (const player of club.squad) {
        player.training = 'balanced';
        player.progress = 0;
        player.wear = 0;
        player.seasonStart = overallOf(player.attributes);
      }
    }
    (career.version as number) = 2;
  }
  // Version 3 added transfers, and the count of matches skipped in a row.
  if ((career.version as number) === 2) {
    career.skipped = 0;
    career.money = CAREER.startingMoney;
    career.market = makeMarket();
    (career.version as number) = 3;
  }
  // Version 4 added League One, for promoted clubs to go up to.
  if ((career.version as number) === 3) {
    career.division = 'leagueTwo';
    career.elsewhere = makeClubs('leagueOne');
    career.version = 4;
  }
}
