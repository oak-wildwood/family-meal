import { ImportDeps, cleanUrl, handleImport, isClaudeCard } from './import-recipe';
import { SafeFetchError } from './safe-fetch';

const SUPABASE = 'https://project.example.test';
const SITE = 'https://family-meal.example.test';
const AUTH = 'Bearer owner-token';

const RECIPE_PAGE = `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Recipe',
  name: 'Test Bean Stew',
  description: 'An invented stew.',
  recipeYield: '4',
  prepTime: 'PT10M',
  recipeIngredient: ['1 can white beans, drained', '2-3 carrots, sliced'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Warm the oil.' },
    { '@type': 'HowToStep', text: 'Add everything.' },
  ],
})}</script>`;

interface Fake {
  deps: ImportDeps;
  calls: { url: string; init?: RequestInit }[];
  inserted: Record<string, unknown>[];
}

/** Supabase as a few canned answers, keyed by what the handler asks for. */
function fake(
  options: {
    user?: boolean;
    drafts?: unknown[];
    recipes?: unknown[];
    names?: string[];
    page?: string | Error;
    insertStatus?: number;
  } = {},
): Fake {
  const calls: Fake['calls'] = [];
  const inserted: Record<string, unknown>[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchFake = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user'))
      return options.user === false ? json({}, 401) : json({ id: 'owner-id' });
    if (url.includes('/rest/v1/recipe_drafts?select=id,published'))
      return json(options.drafts ?? []);
    if (url.includes('/rest/v1/recipes?')) return json(options.recipes ?? []);
    if (url.includes('/rest/v1/ingredients?'))
      return json((options.names ?? ['white beans', 'carrot']).map((name) => ({ name })));
    if (url.includes('/rest/v1/recipe_drafts?select=id') && init?.method === 'POST') {
      inserted.push(JSON.parse(String(init.body)));
      return options.insertStatus
        ? json({}, options.insertStatus)
        : json([{ id: 'new-draft' }], 201);
    }
    return json({ message: 'unexpected' }, 500);
  }) as typeof fetch;
  return {
    calls,
    inserted,
    deps: {
      supabaseUrl: SUPABASE,
      anonKey: 'anon-key',
      siteOrigins: [SITE],
      fetch: fetchFake,
      fetchPage: async (url) => {
        if (options.page instanceof Error) throw options.page;
        return { url, status: 200, contentType: 'text/html', body: options.page ?? RECIPE_PAGE };
      },
    },
  };
}

describe('handleImport', () => {
  it('creates a draft from a recipe page, as the owner', async () => {
    const f = fake();
    const answer = await handleImport(
      { url: 'https://recipes.example.test/stew/?utm_source=x#top' },
      AUTH,
      f.deps,
    );
    expect(answer).toEqual({ status: 200, body: { result: 'created', draftId: 'new-draft' } });

    const [row] = f.inserted;
    expect(row).toMatchObject({
      source_kind: 'site',
      source_url: 'https://recipes.example.test/stew',
      based_on: 'https://recipes.example.test/stew',
      original: { description: 'An invented stew.', steps: ['Warm the oil.', 'Add everything.'] },
    });
    const content = row['content'] as {
      ingredients: unknown[];
      steps: unknown[];
      servings: number;
    };
    expect(content.servings).toBe(4);
    expect(content.ingredients).toEqual([
      {
        qty: 1,
        unit: 'can',
        item: 'white beans, drained',
        original: '1 can white beans, drained',
        ingredientName: 'white beans',
        confirmed: true,
      },
      {
        qty: 2,
        item: 'carrots, sliced',
        original: '2-3 carrots, sliced',
        ingredientName: 'carrot',
        confirmed: false,
      },
    ]);
    expect(content.steps[0]).toEqual({
      text: 'Warm the oil.',
      original: 'Warm the oil.',
      writtenByOwner: false,
    });

    // Every Supabase call carried the owner's own token, never another key.
    for (const call of f.calls) {
      expect(new Headers(call.init?.headers).get('Authorization')).toBe(AUTH);
    }
  });

  it('refuses without a valid sign-in', async () => {
    expect(
      (await handleImport({ url: 'https://x.example.test' }, undefined, fake().deps)).status,
    ).toBe(401);
    expect(
      (await handleImport({ url: 'https://x.example.test' }, AUTH, fake({ user: false }).deps))
        .status,
    ).toBe(401);
  });

  it('refuses a body with neither a link nor text', async () => {
    expect((await handleImport({}, AUTH, fake().deps)).status).toBe(400);
    expect((await handleImport({ url: 'x'.repeat(3000) }, AUTH, fake().deps)).status).toBe(400);
    expect(
      (await handleImport({ url: 'javascript:alert(1)' }, AUTH, fake().deps)).body,
    ).toMatchObject({ error: 'bad_url' });
  });

  it('opens a Family Meal recipe instead of importing it', async () => {
    const answer = await handleImport({ url: `${SITE}/recipes/test-soup` }, AUTH, fake().deps);
    expect(answer.body).toEqual({ result: 'own_recipe', path: '/recipes/test-soup' });
  });

  it('finds an earlier draft of the same link', async () => {
    const f = fake({ drafts: [{ id: 'old-draft', published: null }] });
    const answer = await handleImport({ url: 'https://recipes.example.test/stew/' }, AUTH, f.deps);
    expect(answer.body).toEqual({ result: 'already_imported', draftId: 'old-draft', slug: null });
    expect(f.inserted).toEqual([]);
  });

  it('finds a published recipe based on the same link', async () => {
    const f = fake({ recipes: [{ slug: 'test-bean-stew' }] });
    const answer = await handleImport({ url: 'https://recipes.example.test/stew' }, AUTH, f.deps);
    expect(answer.body).toEqual({
      result: 'already_imported',
      draftId: null,
      slug: 'test-bean-stew',
    });
  });

  it('says when the page has no recipe data', async () => {
    const answer = await handleImport(
      { url: 'https://recipes.example.test/blog' },
      AUTH,
      fake({ page: '<p>Hi</p>' }).deps,
    );
    expect(answer.body).toEqual({ result: 'no_recipe' });
  });

  it('says when the site blocked the request or did not load', async () => {
    const f = fake({ page: new SafeFetchError('http_error', 'The site answered 403', 403) });
    const answer = await handleImport({ url: 'https://recipes.example.test/stew' }, AUTH, f.deps);
    expect(answer.body).toEqual({ result: 'blocked', message: 'The site answered 403' });
  });

  it('refuses a link to a private address', async () => {
    const f = fake({
      page: new SafeFetchError('forbidden_address', 'That address is not on the public internet'),
    });
    expect(
      (await handleImport({ url: 'https://intranet.example.test' }, AUTH, f.deps)).status,
    ).toBe(400);
  });

  it('credits a Claude card as "Claude", never by its share link', async () => {
    const f = fake();
    const text = 'Test Rice\nIngredients\n1 cup rice\nSteps\nCook it.';
    await handleImport({ text, url: 'https://claude.ai/public/artifacts/abc' }, AUTH, f.deps);
    expect(f.inserted[0]).toMatchObject({ source_kind: 'claude-card', based_on: 'Claude' });
  });

  it('creates a draft from pasted text, crediting nothing', async () => {
    const f = fake();
    const answer = await handleImport(
      { text: 'Test Rice\nIngredients\n1 cup rice\nSteps\nCook it.' },
      AUTH,
      f.deps,
    );
    expect(answer.body).toEqual({ result: 'created', draftId: 'new-draft' });
    expect(f.inserted[0]).toMatchObject({
      source_kind: 'pasted',
      source_url: null,
      based_on: null,
    });
    expect((await handleImport({ text: 'nothing useful' }, AUTH, f.deps)).body).toEqual({
      result: 'unreadable_text',
    });
  });

  it('answers 502 when Supabase fails', async () => {
    const f = fake({ insertStatus: 500 });
    expect(
      (await handleImport({ url: 'https://recipes.example.test/stew' }, AUTH, f.deps)).status,
    ).toBe(502);
  });
});

describe('cleanUrl', () => {
  it('drops the fragment and tracking, and keys without a trailing slash or host case', () => {
    expect(cleanUrl('https://Recipes.Example.test/stew/?utm_medium=a&id=2&fbclid=x#jump')).toEqual({
      fetch: 'https://recipes.example.test/stew/?id=2',
      key: 'https://recipes.example.test/stew?id=2',
    });
    expect(cleanUrl('mailto:a@example.test')).toBeNull();
  });
});

describe('isClaudeCard', () => {
  it('knows Claude links', () => {
    expect(isClaudeCard('https://claude.ai/public/artifacts/abc')).toBe(true);
    expect(isClaudeCard('https://notclaude.ai/x')).toBe(false);
  });
});
