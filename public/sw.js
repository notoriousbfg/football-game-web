/*
 * Service worker: keeps a copy of the game in the browser so that it
 * opens and plays with no internet connection.
 *
 * A service worker is a small script the browser runs in the background,
 * between the page and the network. This one does two things:
 *
 *  - when it is first installed, it downloads the page and the files the
 *    page names (the game's script) and stores them;
 *  - on every later request it asks the network first, so a newer version
 *    of the game is picked up whenever there is a connection, and falls
 *    back to the stored copy when there isn't.
 *
 * It is plain JavaScript in public/ because the browser loads it as a file
 * of its own, at a fixed address, outside the game's bundle.
 */

const CACHE = 'football-game';

self.addEventListener('install', (event) => {
  event.waitUntil(storeTheGame().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Take over the page that installed us straight away.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const sameSite = new URL(request.url).origin === self.location.origin;
  if (request.method !== 'GET' || !sameSite) return;
  event.respondWith(networkThenStored(request));
});

/** Downloads the page and every script and stylesheet it names. */
async function storeTheGame() {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'no-cache' });
  await cache.put('./', page.clone());

  const html = await page.text();
  const files = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  await cache.addAll(files);
}

/** The newest copy if there is a connection, the stored one if not. */
async function networkThenStored(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(request, fresh.clone());
    return fresh;
  } catch (offline) {
    // `ignoreSearch` so that the page is found whatever is after a "?".
    const stored = await cache.match(request, { ignoreSearch: true });
    if (stored) return stored;
    throw offline;
  }
}
