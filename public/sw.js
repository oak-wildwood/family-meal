/*
 * Family Meal service worker: makes the site installable and readable offline.
 *
 * Hand-written instead of @angular/service-worker on purpose. Angular's worker
 * answers every navigation with one cached index.html, so /recipes/<slug> would
 * get another page's HTML and fail to hydrate. Here each page is its own
 * server-rendered HTML, fetched from the network first and cached for offline use.
 *
 * Recipes come from Supabase (ADR 0002). A page's HTML carries the data it
 * rendered with, so a cached page works offline on its own. Moving between pages
 * inside the app fetches from Supabase's REST API, so those responses are cached
 * too, by their exact URL. The page sends the URLs in a 'save-recipes' message
 * (main.ts, RecipeStore.offlineSync); the worker can't work them out itself.
 *
 * AnyList is unaffected: it fetches pages server-side, where no worker runs.
 *
 * Updates: each deploy stamps BUILD (scripts/stamp-sw.mjs), so the browser sees a
 * changed worker. The new one installs and then waits; the page shows an "Update
 * ready" toast (src/app/app-update) and sends 'skip-waiting' when the reader taps
 * Update. The very first install has nothing to wait for and takes over at once.
 */
const VERSION = 'v4';
// Replaced with the deploy's build id after `ng build`. Changing it is what makes an update.
const BUILD = '__BUILD__';
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const SHELL = ['/', '/share', '/offline.html', '/manifest.webmanifest'];
/** Old hashed bundles pile up across deploys; keep the newest this many assets. */
const MAX_ASSETS = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      await pages.addAll(SHELL);
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [PAGES, ASSETS];
      for (const key of await caches.keys()) {
        if (!keep.includes(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  // The page asks for this on every load, so recipes added since are saved too.
  if (event.data?.type === 'save-recipes') event.waitUntil(saveAllRecipes(event.data));
  // The reader tapped Update: take over now, and the page reloads on controllerchange.
  if (event.data?.type === 'skip-waiting') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  // The owner's own calls (drafts, sign-in) carry a token. They are private and change
  // as the owner edits, so they always go to the network and are never cached.
  if (request.headers.has('authorization')) return;
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  if (url.origin !== self.location.origin) {
    // Supabase: recipe data and photos. Anything else cross-origin passes through.
    if (url.pathname.startsWith('/rest/v1/')) {
      event.respondWith(networkFirst(request, PAGES, { exact: true }));
    } else if (url.pathname.startsWith('/storage/v1/object/public/')) {
      event.respondWith(staleWhileRevalidate(request));
    }
    return;
  }

  if (request.mode === 'navigate' && url.pathname.replace(/\/$/, '') === '/share') {
    // The Android share sheet opens /share?url=…; one cached copy serves every shared link.
    event.respondWith(networkFirst(new Request('/share'), PAGES, { fallback: '/offline.html' }));
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, PAGES, { fallback: '/offline.html' }));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});

/**
 * Saves every recipe page, its cook mode, its data and its photo. Best effort:
 * offline, it keeps what it has. The URLs come from RecipeStore.offlineSync().
 */
async function saveAllRecipes({ listUrl, recipeUrl, photoBase, headers }) {
  try {
    const res = await fetch(listUrl, { headers, cache: 'no-cache' });
    if (!res.ok) return;
    const pages = await caches.open(PAGES);
    // Clone before reading: a body that has been read can't be cloned.
    await pages.put(listUrl, res.clone());
    const rows = await res.json();
    await trimAssets();
    const assets = await caches.open(ASSETS);
    const save = async (url, init) => {
      try {
        const r = await fetch(url, { ...init, cache: 'no-cache' });
        if (r.ok) await pages.put(url, unredirect(r.clone()));
        return r.ok ? r : undefined;
      } catch {
        // Try again on the next page load.
      }
    };
    await Promise.all(
      // One failed URL (say, a missing photo) shouldn't stop the rest from saving.
      rows.map(async ({ slug }) => {
        await Promise.all([save(`/recipes/${slug}`), save(`/recipes/${slug}/cook`)]);
        const data = await save(recipeUrl.replace('__SLUG__', slug), { headers });
        try {
          // A recipe's photo, so its page looks right offline too.
          const [recipe] = data ? await data.json() : [];
          const image = recipe?.image_path && photoBase + encodeURI(recipe.image_path);
          if (image && !(await assets.match(image))) await assets.add(image);
        } catch {
          // Try again on the next page load.
        }
      }),
    );
  } catch {
    // Offline or a failed request: the next page load tries again.
  }
}

/**
 * A host that redirects /recipes/x to /recipes/x/ gives a "redirected" response,
 * which the browser refuses to use for a page navigation. Copy it into a plain one.
 */
function unredirect(res) {
  return res.redirected
    ? new Response(res.body, { status: res.status, headers: res.headers })
    : res;
}

async function trimAssets() {
  const cache = await caches.open(ASSETS);
  const keys = await cache.keys();
  // Cache keys come back oldest first.
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)),
  );
}

/**
 * `exact` matches the full URL, query included: a REST query's filter is in it, so
 * ignoring the query would answer one recipe's request with another's data.
 */
async function networkFirst(request, cacheName, { fallback, exact = false } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, unredirect(res.clone()));
    // A navigation can't use a redirected response, and /share is fetched as a plain request.
    return unredirect(res);
  } catch {
    const hit = exact
      ? // The saved copy was fetched by the worker, not the page; its Vary headers can differ.
        await cache.match(request, { ignoreVary: true })
      : ((await cache.match(request, { ignoreSearch: true })) ??
        (await matchTrailing(cache, request)));
    if (hit) return hit;
    if (fallback) return (await cache.match(fallback)) ?? Response.error();
    return Response.error();
  }
}

/** "/recipes/x/" and "/recipes/x" are the same page. */
function matchTrailing(cache, request) {
  const url = new URL(request.url);
  const alt =
    url.pathname.endsWith('/') && url.pathname !== '/'
      ? url.pathname.slice(0, -1)
      : `${url.pathname}/`;
  return cache.match(alt);
}

/** Scripts and styles have hashed names; fonts and photos rarely change. Serve fast, refresh behind. */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  const fresh = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => undefined);
  return hit ?? (await fresh) ?? Response.error();
}
