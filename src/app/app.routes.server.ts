import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Public pages render on the server for every request, from the database (ADR 0002).
 * AnyList fetches the HTML and runs no JavaScript, so the JSON-LD must be in what the
 * server sends; a recipe route on RenderMode.Client would import nothing.
 *
 * Owner pages (/admin, /plan, /pantry) use RenderMode.Client: they sit behind sign-in,
 * have nothing to import, and only the browser holds the session. They read the
 * Supabase config from /api/config (loadSupabaseConfig) instead of the page.
 */

/**
 * A CDN may keep a page for 5 minutes and serve it stale for a day while it fetches a
 * fresh copy, so the server renders only on a miss. Browsers always revalidate
 * (max-age=0). Publishing clears the recipe's cached pages by tag (server/cache), so an
 * edit shows at once.
 */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';

const publicPage = {
  renderMode: RenderMode.Server,
  headers: { 'Cache-Control': PUBLIC_CACHE_CONTROL },
} as const;

export const serverRoutes: ServerRoute[] = [
  { path: '', ...publicPage },
  { path: 'recipes/:slug', ...publicPage },
  { path: 'recipes/:slug/cook', ...publicPage },
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Server },
];
