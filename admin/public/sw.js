/*
 * The household app's service worker (ADR 0008), scoped to /admin/. The recipe site has its
 * own (public/sw.js), which passes every /admin/ request through to this one.
 *
 * The household app renders in the browser only, so every /admin/ page is the same
 * index.html: a navigation goes to the network first, and offline it gets the saved copy.
 * Scripts and styles have hashed names, so they are served from the cache and refreshed
 * behind. Hand-written for the same reasons as the site's.
 *
 * Household data (the plan, the pantry, the grocery list) is never cached here: every call
 * carries the signed-in token, and the app keeps its own offline copy and queue of changes.
 *
 * Updates work as on the site: each deploy stamps BUILD (scripts/stamp-sw.mjs), the new
 * worker waits, and the update toast sends 'skip-waiting' when Update is tapped.
 */
const VERSION = 'v1';
// Replaced with the deploy's build id after `ng build`. Changing it is what makes an update.
const BUILD = '__BUILD__';
const PAGES = `admin-pages-${VERSION}`;
const ASSETS = `admin-assets-${VERSION}`;
const INDEX = '/admin/index.html';
const SHELL = [INDEX, '/admin/manifest.webmanifest'];
/** Old hashed bundles pile up across deploys; keep the newest this many assets. */
const MAX_ASSETS = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [PAGES, ASSETS];
      for (const key of await caches.keys()) {
        // Only this worker's caches: the site's worker owns the rest of this origin's.
        if (key.startsWith('admin-') && !keep.includes(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.headers.has('authorization')) return;
  if (!url.pathname.startsWith('/admin/') && url.pathname !== '/admin') {
    // The shared icons and fonts: fast from the cache, refreshed behind.
    if (/^\/(icons|media)\/|\.(woff2|svg|png)$/.test(url.pathname)) {
      event.respondWith(staleWhileRevalidate(request));
    }
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(page(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});

/** Every /admin/ page is index.html: fetch it fresh, or answer with the saved one offline. */
async function page(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected) await cache.put(INDEX, res.clone());
    return res.redirected
      ? new Response(res.body, { status: res.status, headers: res.headers })
      : res;
  } catch {
    return (await cache.match(INDEX)) ?? Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  const fresh = fetch(request)
    .then(async (res) => {
      if (res.ok) {
        await cache.put(request, res.clone());
        await trimAssets(cache);
      }
      return res;
    })
    .catch(() => undefined);
  return hit ?? (await fresh) ?? Response.error();
}

async function trimAssets(cache) {
  const keys = await cache.keys();
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)),
  );
}
