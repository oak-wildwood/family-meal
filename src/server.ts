import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { dangerouslyDeleteByTag } from '@vercel/functions';
import express from 'express';
import { join } from 'node:path';
import { supabaseConfigFromEnv } from '@shared/supabase-config';
import { DEFAULT_SITE_ORIGIN } from '@shared/site-origin';
import { handleImport } from './server/import/import-recipe';
import { MAX_PHOTO_BYTES } from './server/import/photo';
import { safeFetch, safeFetchBytes, safeUnshorten } from './server/import/safe-fetch';
import { isGoogleShareHop } from './server/import/share-link';
import { REFRESH_PATH, cacheTagsFor, refreshRecipe } from './server/cache/page-cache';
import { KEEP_AWAKE_PATH, pingDatabase } from './server/keep-awake/keep-awake';

/**
 * The Node server (ADR 0002). Static files come from the browser build; every page is
 * rendered by Angular from the database. Needs SUPABASE_URL and SUPABASE_ANON_KEY.
 *
 * Hostnames the server answers are in angular.json (`security.allowedHosts`); add more
 * with NG_ALLOWED_HOSTS. A request from a host not on the list gets a 400, never a
 * client-rendered page with no JSON-LD.
 */
const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine({
  // Angular falls back to client-side rendering (no JSON-LD) when it sees an
  // X-Forwarded-* header it wasn't told to trust. Proxies and CDNs add these.
  trustProxyHeaders: [
    'x-forwarded-for',
    'x-forwarded-host',
    'x-forwarded-port',
    'x-forwarded-proto',
  ],
});

/** Bundles have a content hash in the name, so they never change. */
const HASHED = /-[A-Z0-9]{8}\.(js|css)$/;

app.disable('x-powered-by');

// Keep the site out of search results (AGENTS.md). Vercel sets it too, in vercel.json.
app.use((_req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex');
  next();
});

// Owner pages render in the browser, with no transfer state to carry the Supabase
// config, so they read it here. Both values are public by design (ADR 0001).
app.get('/api/config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(supabaseConfigFromEnv(process.env));
  } catch (error) {
    res.status(503).json({ error: (error as Error).message });
  }
});

// Vercel's daily cron calls this so the hosted Supabase project never pauses (ADR 0006).
app.get(KEEP_AWAKE_PATH, async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  let config;
  try {
    config = supabaseConfigFromEnv(process.env);
  } catch (error) {
    res.status(503).json({ error: (error as Error).message });
    return;
  }
  res.status((await pingDatabase(config)) ? 204 : 503).end();
});

// Imports a shared or pasted link, or pasted text, into a private draft (#66, ADR 0005).
// Signed-in owner only; it calls Supabase with the caller's own token.
app.post('/api/import', express.json({ limit: '100kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  let config;
  try {
    config = supabaseConfigFromEnv(process.env);
  } catch (error) {
    res.status(503).json({ error: 'unavailable', message: (error as Error).message });
    return;
  }
  const answer = await handleImport(req.body, req.get('authorization'), {
    supabaseUrl: config.url,
    anonKey: config.anonKey,
    siteOrigins: [DEFAULT_SITE_ORIGIN, `${req.protocol}://${req.get('host')}`],
    fetchPage: (url) => safeFetch(url),
    resolveShareLink: (url) => safeUnshorten(url, isGoogleShareHop),
    fetchFile: (url) =>
      safeFetchBytes(
        url,
        { maxBytes: MAX_PHOTO_BYTES, timeoutMs: 6000 },
        'image/webp,image/jpeg,image/png;q=0.9,image/*;q=0.5',
      ),
    readClaudeCard: cardReader(req.get('authorization')),
    fetch,
  });
  res.status(answer.status).json(answer.body);
});

// Clears a just-published recipe's cached pages (#103 follow-up), so an edit shows at once.
// Admin only. Off Vercel there is no CDN cache, and the purge does nothing.
app.post(REFRESH_PATH, express.json({ limit: '1kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  let config;
  try {
    config = supabaseConfigFromEnv(process.env);
  } catch (error) {
    res.status(503).json({ error: (error as Error).message });
    return;
  }
  const answer = await refreshRecipe(req.body, req.get('authorization'), {
    supabaseUrl: config.url,
    anonKey: config.anonKey,
    fetch,
    // Delete rather than invalidate: invalidating serves the stale page once more.
    purge: (tags) => dangerouslyDeleteByTag(tags),
  });
  if (answer.body) res.status(answer.status).json(answer.body);
  else res.status(answer.status).end();
});

/**
 * Reads a Claude card through api/claude-card.mjs, a separate Vercel Function that runs
 * headless Chromium. It is called on the production domain, which Vercel's deployment
 * protection leaves open, with the owner's own token. Off Vercel there is no such
 * function, so a card link falls back to asking the owner to paste the card.
 */
function cardReader(
  authorization: string | undefined,
): ((url: string) => Promise<string | null>) | undefined {
  const host = process.env['VERCEL_PROJECT_PRODUCTION_URL'];
  if (!host || !authorization) return undefined;
  return async (url) => {
    const answer = await fetch(`https://${host}/api/claude-card`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authorization },
      body: JSON.stringify({ url }),
      // The card function stops at about 35 s (Chromium start plus 28 s); this leaves the SSR function's 60 s room
      // for the fallback (fetching the page) and saving the draft.
      signal: AbortSignal.timeout(40_000),
    });
    if (!answer.ok) return null;
    const { text } = (await answer.json()) as { text?: unknown };
    return typeof text === 'string' ? text : null;
  };
}

app.use(
  express.static(browserDistFolder, {
    index: false,
    redirect: false,
    setHeaders: (res, path) => {
      res.setHeader(
        'Cache-Control',
        HASHED.test(path)
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=0, must-revalidate',
      );
    },
  }),
);

// The household app (ADR 0008) is static and client-only: every /admin/ page is its
// index.html. On Vercel, vercel.json does this; here it is for running the build locally.
app.get(/^\/admin(\/.*)?$/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(join(browserDistFolder, 'admin', 'index.html'));
});

app.use((req, res, next) => {
  // Cache tags let publishing clear a recipe's cached pages (server/cache/page-cache.ts).
  const tags = cacheTagsFor(req.path);
  if (tags) res.setHeader('Vercel-Cache-Tag', tags);
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

// Every path is an Angular route (unknown ones redirect Home), so Angular answers
// nothing only when the navigation failed, such as the database being down. Say so
// with a 503 a CDN won't keep, instead of Express's default 404.
app.use((_req, res) => {
  res.status(503).set('Cache-Control', 'no-store').type('text').send('Recipes are unavailable.');
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) throw error;
    console.log(`Node server listening on http://localhost:${port}`);
  });
}

/** The request handler used by the Angular CLI (dev server and build) and by Vercel. */
export const reqHandler = createNodeRequestHandler(app);
