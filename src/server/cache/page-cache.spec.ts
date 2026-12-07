import { RefreshDeps, cacheTagsFor, refreshRecipe } from './page-cache';

const SUPABASE = 'https://project.example.test';

function deps(options: { user?: boolean; admin?: boolean; purgeFails?: boolean } = {}) {
  const purged: string[][] = [];
  const calls: string[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const d: RefreshDeps = {
    supabaseUrl: SUPABASE,
    anonKey: 'anon',
    fetch: (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/auth/v1/user'))
        return options.user === false ? json({}, 401) : json({ id: 'user-1' });
      if (url.includes('/rest/v1/household_members?'))
        return json(options.admin === false ? [] : [{ role: 'admin' }]);
      return json({}, 500);
    }) as typeof fetch,
    purge: async (tags) => {
      if (options.purgeFails) throw new Error('429');
      purged.push(tags);
    },
  };
  return { d, purged, calls };
}

describe('cacheTagsFor', () => {
  it('tags recipe pages with their recipe and Home with all recipes', () => {
    expect(cacheTagsFor('/')).toBe('recipes');
    expect(cacheTagsFor('/recipes/test-soup')).toBe('recipe-test-soup,recipes');
    expect(cacheTagsFor('/recipes/test-soup/cook')).toBe('recipe-test-soup,recipes');
    expect(cacheTagsFor('/admin')).toBeNull();
    expect(cacheTagsFor('/recipes/Bad,Slug')).toBeNull();
  });
});

describe('refreshRecipe', () => {
  it('clears a recipe’s pages and Home for an admin', async () => {
    const { d, purged, calls } = deps();
    const answer = await refreshRecipe({ slug: 'test-soup' }, 'Bearer t', d);
    expect(answer.status).toBe(204);
    expect(purged).toEqual([['recipe-test-soup', 'recipes']]);
    expect(calls[1]).toContain('user_id=eq.user-1&role=eq.admin');
  });

  it('refuses anyone who isn’t an admin, or isn’t signed in', async () => {
    for (const [auth, options] of [
      [undefined, {}],
      ['Bearer t', { user: false }],
      ['Bearer t', { admin: false }],
    ] as const) {
      const { d, purged } = deps(options);
      expect((await refreshRecipe({ slug: 'test-soup' }, auth, d)).status).toBe(403);
      expect(purged).toEqual([]);
    }
  });

  it('refuses a slug that isn’t one', async () => {
    const { d } = deps();
    expect((await refreshRecipe({ slug: 'a,b' }, 'Bearer t', d)).status).toBe(400);
    expect((await refreshRecipe(null, 'Bearer t', d)).status).toBe(400);
  });

  it('says when the purge failed', async () => {
    const { d } = deps({ purgeFails: true });
    expect((await refreshRecipe({ slug: 'test-soup' }, 'Bearer t', d)).status).toBe(502);
  });
});
