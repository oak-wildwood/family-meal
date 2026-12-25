import {
  ImportDeps,
  claudeCardUrl,
  cleanUrl,
  handleImport,
  isClaudeCard,
  toDraft,
} from './import-recipe';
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
  photoFetches: string[];
}

/** Supabase as a few canned answers, keyed by what the handler asks for. */
function fake(
  options: {
    user?: boolean;
    drafts?: unknown[];
    recipes?: unknown[];
    names?: string[];
    /** What my_household_id() answers; 'household-1' by default. */
    household?: string | null;
    page?: string | Error;
    insertStatus?: number;
    /** The photo the site serves; none by default (the fetch fails). */
    photo?: Uint8Array;
    uploadStatus?: number;
    /** Where a share.google link points; an Error when Google doesn't answer. */
    shareTarget?: string | null | Error;
  } = {},
): Fake {
  const calls: Fake['calls'] = [];
  const inserted: Record<string, unknown>[] = [];
  const photoFetches: string[] = [];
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
    if (url.endsWith('/rest/v1/rpc/my_household_id'))
      return json(options.household === undefined ? 'household-1' : options.household);
    if (url.includes('/rest/v1/ingredients?'))
      return json((options.names ?? ['white beans', 'carrot']).map((name) => ({ name })));
    if (url.includes('/rest/v1/recipe_drafts?select=id') && init?.method === 'POST') {
      inserted.push(JSON.parse(String(init.body)));
      return options.insertStatus
        ? json({}, options.insertStatus)
        : json([{ id: 'new-draft' }], 201);
    }
    if (url.includes('/storage/v1/object/recipe-photos/imports/')) {
      if (init?.method === 'DELETE') return json({});
      return json({ Key: 'x' }, options.uploadStatus ?? 200);
    }
    return json({ message: 'unexpected' }, 500);
  }) as typeof fetch;
  return {
    calls,
    inserted,
    photoFetches,
    deps: {
      supabaseUrl: SUPABASE,
      anonKey: 'anon-key',
      siteOrigins: [SITE],
      fetch: fetchFake,
      fetchPage: async (url) => {
        if (options.page instanceof Error) throw options.page;
        return { url, status: 200, contentType: 'text/html', body: options.page ?? RECIPE_PAGE };
      },
      resolveShareLink: async () => {
        if (options.shareTarget instanceof Error) throw options.shareTarget;
        return options.shareTarget ?? null;
      },
      fetchFile: async (url) => {
        photoFetches.push(url);
        if (!options.photo) throw new SafeFetchError('http_error', 'The site answered 404', 404);
        return { contentType: 'image/jpeg', body: options.photo };
      },
    },
  };
}

describe('handleImport', () => {
  it('matches lines against the household’s ingredient names', async () => {
    const f = fake();
    await handleImport({ url: 'https://recipes.example.test/stew' }, AUTH, f.deps);
    const urls = f.calls.map((c) => c.url);
    expect(urls.some((u) => u.endsWith('/rest/v1/rpc/my_household_id'))).toBe(true);
    expect(
      urls.some((u) => u.includes('ingredients?select=name&household_id=eq.household-1')),
    ).toBe(true);
  });

  it('matches nothing for someone in no household', async () => {
    const f = fake({ household: null });
    await handleImport({ url: 'https://recipes.example.test/stew' }, AUTH, f.deps);
    expect(f.calls.some((c) => c.url.includes('/rest/v1/ingredients?'))).toBe(false);
  });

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

  describe('a share.google link', () => {
    const SHARED = 'https://share.google/abc123';
    const STEW = 'https://recipes.example.test/stew';

    it('saves and credits the page it points to', async () => {
      const f = fake({ shareTarget: `${STEW}/?utm_source=google` });
      const answer = await handleImport({ url: SHARED }, AUTH, f.deps);
      expect(answer.body).toEqual({ result: 'created', draftId: 'new-draft' });
      expect(f.inserted[0]).toMatchObject({ source_url: STEW, based_on: STEW });
    });

    it('credits the page when the recipe text is pasted instead', async () => {
      const f = fake({ shareTarget: STEW });
      const text = 'Test Rice\nIngredients\n1 cup rice\nSteps\nCook it.';
      await handleImport({ url: SHARED, text }, AUTH, f.deps);
      expect(f.inserted[0]).toMatchObject({ source_url: STEW, based_on: STEW });
    });

    it('looks for an earlier import under the real link', async () => {
      const f = fake({ shareTarget: STEW, recipes: [{ slug: 'test-stew' }] });
      const answer = await handleImport({ url: SHARED }, AUTH, f.deps);
      expect(answer.body).toMatchObject({ result: 'already_imported', slug: 'test-stew' });
      expect(f.calls.some((c) => c.url.includes(encodeURIComponent(STEW)))).toBe(true);
    });

    it('opens a Family Meal recipe shared through Google', async () => {
      const f = fake({ shareTarget: `${SITE}/recipes/test-soup` });
      expect((await handleImport({ url: SHARED }, AUTH, f.deps)).body).toMatchObject({
        result: 'own_recipe',
      });
    });

    it('still imports through the share link when Google does not say', async () => {
      for (const shareTarget of [null, new SafeFetchError('timeout', 'The site took too long')]) {
        const f = fake({ shareTarget });
        await handleImport({ url: SHARED }, AUTH, f.deps);
        expect(f.inserted[0]).toMatchObject({ source_url: SHARED });
      }
    });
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

  describe('a Claude card link', () => {
    const CARD = 'https://claude.ai/public/artifacts/0a1b2c3d-0000-4000-8000-123456789abc';
    const CARD_TEXT = 'Test Rice\n4\nservings\nIngredients\n1 cup rice\nSteps\n1\nCook: Cook it.';

    it('reads the rendered card and credits it to Claude', async () => {
      const f = fake({ page: '<main></main>' });
      const read: string[] = [];
      f.deps.readClaudeCard = async (url) => (read.push(url), CARD_TEXT);
      const answer = await handleImport({ url: `${CARD}/embed?x=1` }, AUTH, f.deps);
      expect(answer.body).toEqual({ result: 'created', draftId: 'new-draft' });
      expect(read).toEqual([CARD]);
      expect(f.inserted[0]).toMatchObject({
        source_kind: 'claude-card',
        based_on: 'Claude',
        content: { name: 'Test Rice', servings: 4, steps: [{ title: 'Cook', text: 'Cook it.' }] },
      });
    });

    it('falls back to the page, and so to pasting, when the card can’t be read', async () => {
      for (const reader of [async () => null, async () => Promise.reject(new Error('down'))]) {
        const f = fake({ page: '<main></main>' });
        f.deps.readClaudeCard = reader;
        expect((await handleImport({ url: CARD }, AUTH, f.deps)).body).toEqual({
          result: 'no_recipe',
        });
      }
    });

    it('checks for an earlier import before opening the card', async () => {
      const f = fake({ drafts: [{ id: 'old-draft', published: null }] });
      let opened = false;
      f.deps.readClaudeCard = async () => ((opened = true), CARD_TEXT);
      await handleImport({ url: CARD }, AUTH, f.deps);
      expect(opened).toBe(false);
    });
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

describe('handleImport photos', () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const WITH_PHOTO = RECIPE_PAGE.replace(
    '"@type":"Recipe",',
    '"@type":"Recipe","image":["/img/stew-300x200.jpg","/img/stew.jpg"],',
  );
  const STEW = 'https://recipes.example.test/stew';
  const content = (f: Fake) => f.inserted[0]['content'] as { imagePath: string | null };
  const uploads = (f: Fake) =>
    f.calls.filter((c) => c.url.includes('/storage/v1/') && c.init?.method === 'POST');

  it('copies the recipe photo into storage, as the owner', async () => {
    const f = fake({ page: WITH_PHOTO, photo: JPEG });
    await handleImport({ url: STEW }, AUTH, f.deps);
    expect(f.photoFetches).toEqual(['https://recipes.example.test/img/stew.jpg']);
    expect(content(f).imagePath).toMatch(/^imports\/[0-9a-f-]{36}\.jpg$/);
    const [upload] = uploads(f);
    expect(upload.url).toBe(`${SUPABASE}/storage/v1/object/recipe-photos/${content(f).imagePath}`);
    const headers = new Headers(upload.init?.headers);
    expect(headers.get('Authorization')).toBe(AUTH);
    expect(headers.get('Content-Type')).toBe('image/jpeg');
  });

  it('starts without a photo when it is missing, not an image, or fails to store', async () => {
    for (const options of [
      { page: WITH_PHOTO },
      { page: WITH_PHOTO, photo: new TextEncoder().encode('<html>not found</html>') },
      { page: WITH_PHOTO, photo: JPEG, uploadStatus: 403 },
      { photo: JPEG },
    ]) {
      const f = fake(options);
      const answer = await handleImport({ url: STEW }, AUTH, f.deps);
      expect(answer.body).toEqual({ result: 'created', draftId: 'new-draft' });
      expect(content(f).imagePath).toBeNull();
    }
  });

  it('removes the photo when another tab imported the link first', async () => {
    const f = fake({ page: WITH_PHOTO, photo: JPEG, insertStatus: 409 });
    await handleImport({ url: STEW }, AUTH, f.deps);
    const removed = f.calls.filter((c) => c.init?.method === 'DELETE');
    expect(removed.map((c) => c.url)).toEqual([uploads(f)[0].url]);
  });

  it('takes no photo for pasted text or a Claude card', async () => {
    const f = fake({ page: WITH_PHOTO, photo: JPEG });
    await handleImport({ url: 'https://claude.ai/public/artifacts/abc' }, AUTH, f.deps);
    await handleImport(
      { text: 'Test Rice\nIngredients\n1 cup rice\nSteps\nCook it.' },
      AUTH,
      f.deps,
    );
    expect(f.photoFetches).toEqual([]);
  });
});

describe('claudeCardUrl', () => {
  it('keeps only a card link, in its plain form', () => {
    const id = '0a1b2c3d-0000-4000-8000-123456789abc';
    expect(claudeCardUrl(`https://claude.ai/public/artifacts/${id.toUpperCase()}/embed?a=1`)).toBe(
      `https://claude.ai/public/artifacts/${id}`,
    );
    expect(claudeCardUrl('https://claude.ai/public/artifacts/abc')).toBeNull();
    expect(claudeCardUrl(`https://claude.ai/chat/${id}`)).toBeNull();
    expect(claudeCardUrl(`https://evil.example/public/artifacts/${id}`)).toBeNull();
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

describe('toDraft', () => {
  it('drops the page’s own buttons from the ingredient lines', () => {
    const { content } = toDraft(
      {
        name: 'Test Noodles',
        description: null,
        ingredients: ['Deselect All', '1/4 cup creamy peanut butter'],
        steps: [{ text: 'Mix.' }],
        servings: 2,
        prepMinutes: 5,
        cookMinutes: 10,
        totalMinutes: 15,
        category: null,
      },
      ['butter'],
    );
    expect(content.ingredients.map((l) => l.original)).toEqual(['1/4 cup creamy peanut butter']);
    expect(content.ingredients[0].ingredientName).toBe('creamy peanut butter');
  });

  it('moves a step’s short lead-in into its title, whatever the source', () => {
    const { content, original } = toDraft(
      {
        name: 'Test Noodles',
        description: null,
        ingredients: ['1/4 cup chopped peanuts'],
        steps: [
          { text: 'Make the peanut crisp: Stir the chopped peanuts into the oil.' },
          { title: 'Boil', text: 'Prep: cook the noodles.' },
          { text: 'Serve.' },
        ],
        servings: 2,
        prepMinutes: 5,
        cookMinutes: 10,
        totalMinutes: 15,
        category: null,
      },
      [],
    );
    expect(content.steps.map(({ title, text }) => ({ title, text }))).toEqual([
      { title: 'Make the peanut crisp', text: 'Stir the chopped peanuts into the oil.' },
      { title: 'Boil', text: 'Prep: cook the noodles.' },
      { title: undefined, text: 'Serve.' },
    ]);
    expect(original.steps![0]).toBe('Stir the chopped peanuts into the oil.');
  });
});
