/**
 * Public pages are cached by Vercel's CDN (app.routes.server.ts), so a published edit
 * would show only once the cached copy expires. Each page carries cache tags, and
 * publishing clears its recipe's tags, so the next visit (and AnyList) gets the new page.
 */

/** Tag on every page that lists or shows recipes, so a new or renamed recipe shows on Home. */
export const ALL_RECIPES_TAG = 'recipes';

/** The `Vercel-Cache-Tag` header for a public page path, or null for pages with no recipe. */
export function cacheTagsFor(path: string): string | null {
  if (path === '/' || path === '') return ALL_RECIPES_TAG;
  const slug = /^\/recipes\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/cook)?\/?$/.exec(path)?.[1];
  return slug ? `${recipeTag(slug)},${ALL_RECIPES_TAG}` : null;
}

export function recipeTag(slug: string): string {
  return `recipe-${slug}`;
}

export { REFRESH_PATH } from '../../app/drafts/draft-store';

export interface RefreshDeps {
  supabaseUrl: string;
  anonKey: string;
  fetch: typeof fetch;
  /** Drops cached pages carrying these tags (Vercel's dangerouslyDeleteByTag). */
  purge: (tags: string[]) => Promise<void>;
}

/**
 * Clears the cached pages for one recipe, and Home. Only a household admin may (ADR 0007):
 * anyone else could make every visit render on the server. The page itself is public, so
 * clearing it reveals nothing.
 */
export async function refreshRecipe(
  body: unknown,
  authorization: string | undefined,
  deps: RefreshDeps,
): Promise<{ status: number; body?: { error: string } }> {
  const slug = (body as { slug?: unknown } | null)?.slug;
  if (typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return { status: 400, body: { error: 'bad_slug' } };
  const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
  if (!token || !(await isAdmin(token, deps))) return { status: 403, body: { error: 'not_admin' } };
  try {
    await deps.purge([recipeTag(slug), ALL_RECIPES_TAG]);
  } catch {
    return { status: 502, body: { error: 'purge_failed' } };
  }
  return { status: 204 };
}

async function isAdmin(token: string, deps: RefreshDeps): Promise<boolean> {
  const headers = { apikey: deps.anonKey, Authorization: `Bearer ${token}` };
  try {
    const user = await deps.fetch(`${deps.supabaseUrl}/auth/v1/user`, { headers });
    if (!user.ok) return false;
    const { id } = (await user.json()) as { id?: string };
    if (!id) return false;
    const rows = await deps.fetch(
      `${deps.supabaseUrl}/rest/v1/household_members?select=role` +
        `&user_id=eq.${encodeURIComponent(id)}&role=eq.admin&limit=1`,
      { headers },
    );
    return rows.ok && ((await rows.json()) as unknown[]).length > 0;
  } catch {
    return false;
  }
}
