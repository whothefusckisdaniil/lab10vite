/* LASTPICK service worker: works offline during the pick phase.
 *  - pages: network first, the cached app shell when offline (only the app's
 *    own page is stored as the shell, never a static page);
 *  - /data/*.json, /builds/*.json: network first, cache when offline. Their
 *    URLs carry the build's data hash (?v=), which the browser caches for
 *    good; the offline copy is kept under the bare path, so each refresh
 *    replaces it instead of piling up;
 *  - hashed assets, portraits, medals, icons, fonts: cache first.
 * Bump VERSION to drop old caches. */
const VERSION = 'lastpick-v2';
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, fallbackUrl, store = true) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(request);
    if (res.ok && store) cache.put(fallbackUrl ?? request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(fallbackUrl ?? request, { ignoreSearch: !!fallbackUrl });
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  // only real files: a missing portrait is rewritten to index.html (text/html)
  if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // sign-in and synced settings always go straight to the server
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    // only the app's own page is the offline shell: a hero or tool page (static HTML) must not replace it
    event.respondWith(networkFirst(req, '/', url.pathname === '/' || url.pathname === '/ru/'));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/data/') || url.pathname.startsWith('/builds/')) event.respondWith(networkFirst(req, url.pathname));
    else if (/^\/(assets|heroes|ranks|icons|brand)\//.test(url.pathname) || url.pathname === '/favicon.svg') event.respondWith(cacheFirst(req));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(cacheFirst(req));
});
