/**
 * Makes the game playable with no internet connection.
 *
 * The game is one page and one script, with nothing fetched while it runs,
 * so all it takes is for the browser to keep its own copy of those files.
 * That is done by a service worker (public/sw.js), which this registers.
 * After one visit with a connection, the same address opens offline.
 *
 * Only the built game does this. While developing (`npm run dev`) a stored
 * copy would get in the way of seeing changes.
 */
export function keepPlayableOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  // A relative address, so it works wherever the game is hosted (see vite.config.ts).
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('The game could not be stored for playing offline:', error);
  });
}
