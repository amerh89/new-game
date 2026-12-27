/* Stunt Master service worker.
 * /assets/*   cache first   (file names contain a content hash, so they never go stale)
 * pages       network first (new versions show up at once, cached copy when offline)
 * the rest    network first with a cached fallback
 */
const VERSION = 'v1';
const SHELL = `stunt-shell-${VERSION}`;
const ASSETS = `stunt-assets-${VERSION}`;
const CORE = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stunt-') && k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Only complete, successful, same-origin answers are worth keeping. */
const keepable = (res) => res && res.status === 200 && res.type === 'basic';
/** The host answers unknown paths with index.html; never store that as an asset. */
const isPage = (res) => (res.headers.get('content-type') || '').includes('text/html');

async function assetFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (keepable(res) && !isPage(res)) await cache.put(request, res.clone());
  return res;
}

async function networkFirst(request, key) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (keepable(res) && (key === '/' || !isPage(res))) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/assets/')) event.respondWith(assetFirst(request));
  else if (request.mode === 'navigate') event.respondWith(networkFirst(request, '/'));
  else event.respondWith(networkFirst(request, url.pathname));
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'precache') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSETS);
      const want = event.data.urls.filter((u) => new URL(u).origin === self.location.origin && new URL(u).pathname.startsWith('/assets/'));
      if (!want.length) return;
      await Promise.all(want.map((u) => assetFirst(new Request(u)).catch(() => undefined)));
      // Drop files from earlier releases.
      for (const req of await cache.keys()) if (!want.includes(req.url)) await cache.delete(req);
    })(),
  );
});
