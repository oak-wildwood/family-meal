import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { readFileSync, readdirSync } from 'node:fs';
import { firstValueFrom } from 'rxjs';
import { SUPABASE_CONFIG } from '../supabase-config';
import { Recipe } from './recipe.model';
import { RecipeRow, RecipeStore, toRecipe, toSummary } from './recipe-store';

const SUPABASE = 'https://project.example.test';

const ROW: RecipeRow = {
  slug: 'test-soup',
  name: 'Test soup',
  description: 'A soup for tests.',
  servings: 4,
  prep_minutes: 10,
  cook_minutes: 20,
  total_minutes: 30,
  category: null,
  tags: ['soup'],
  image_path: 'test soup.jpg',
  based_on: null,
  notes: [],
  // Out of order on purpose: PostgREST doesn't promise embedded rows in position order.
  recipe_ingredients: [
    { position: 2, qty: null, unit: null, item: 'Salt, to taste', group_name: null },
    { position: 1, qty: 1.5, unit: 'cups', item: 'brown lentils, rinsed', group_name: 'Soup' },
  ],
  recipe_steps: [
    { position: 2, title: null, text: 'Simmer.', timer_minutes: 20 },
    { position: 1, title: 'Start', text: 'Rinse the lentils.', timer_minutes: null },
  ],
};

/** A recipe file as the database holds it (what scripts/import-recipes.mjs loads). */
function asRow(r: Recipe): RecipeRow {
  return {
    slug: r.slug,
    name: r.name,
    description: r.description,
    servings: r.servings,
    prep_minutes: r.prepMinutes,
    cook_minutes: r.cookMinutes,
    total_minutes: r.totalMinutes,
    category: r.category ?? null,
    tags: r.tags,
    image_path: null,
    based_on: r.basedOn ?? null,
    notes: r.notes ?? [],
    vessel: r.vessel ?? null,
    recipe_ingredients: r.ingredients.map((i, index) => ({
      position: index + 1,
      qty: i.qty ?? null,
      unit: i.unit ?? null,
      item: i.item,
      group_name: i.group ?? null,
      key: i.key ?? null,
      scale: typeof i.scale === 'string' && i.scale !== 'linear' ? i.scale : null,
      scale_min: typeof i.scale === 'object' ? i.scale.min : null,
    })),
    recipe_steps: r.steps.map((s, index) => ({
      position: index + 1,
      title: s.title ?? null,
      text: s.text,
      timer_minutes: s.timerMinutes ?? null,
    })),
  };
}

describe('toRecipe', () => {
  it('orders lines and steps by position and drops empty fields', () => {
    expect(toRecipe(ROW, SUPABASE)).toEqual({
      slug: 'test-soup',
      name: 'Test soup',
      description: 'A soup for tests.',
      servings: 4,
      prepMinutes: 10,
      cookMinutes: 20,
      totalMinutes: 30,
      tags: ['soup'],
      ingredients: [
        { qty: 1.5, unit: 'cups', item: 'brown lentils, rinsed', group: 'Soup' },
        { item: 'Salt, to taste' },
      ],
      steps: [
        { title: 'Start', text: 'Rinse the lentils.' },
        { text: 'Simmer.', timerMinutes: 20 },
      ],
      image: `${SUPABASE}/storage/v1/object/public/recipe-photos/test%20soup.jpg`,
    });
  });

  it('reads keys, scale rules and the vessel', () => {
    const recipe = toRecipe(
      {
        ...ROW,
        vessel: { kind: 'pressure-cooker', quarts: 6 },
        recipe_ingredients: [
          {
            position: 1,
            qty: 1,
            unit: 'cup',
            item: 'broth',
            group_name: null,
            key: 'broth',
            scale: null,
            scale_min: '0.75',
          },
          {
            position: 2,
            qty: 1,
            unit: null,
            item: 'bay leaf',
            group_name: null,
            key: null,
            scale: 'whole',
            scale_min: null,
          },
        ],
      },
      SUPABASE,
    );
    expect(recipe.vessel).toEqual({ kind: 'pressure-cooker', quarts: 6 });
    expect(recipe.ingredients).toEqual([
      { qty: 1, unit: 'cup', item: 'broth', key: 'broth', scale: { min: 0.75 } },
      { qty: 1, item: 'bay leaf', scale: 'whole' },
    ]);
  });

  it('reads a numeric qty sent as a string', () => {
    const row = { ...ROW, recipe_ingredients: [{ ...ROW.recipe_ingredients[1], qty: '0.25' }] };
    expect(toRecipe(row, SUPABASE).ingredients[0].qty).toBe(0.25);
  });

  // The pages used to render from these files. Rendering from the database must not
  // change a single field, or the JSON-LD AnyList imports changes with it.
  it('gives back every recipe file unchanged from its database row', () => {
    const dir = 'public/recipes';
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'index.json')) {
      const recipe = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as Recipe;
      expect(toRecipe(asRow(recipe), SUPABASE)).toEqual(recipe);
    }
  });
});

describe('toSummary', () => {
  it('keeps what Home shows, ingredients in order', () => {
    expect(toSummary(ROW)).toEqual({
      slug: 'test-soup',
      name: 'Test soup',
      tags: ['soup'],
      totalMinutes: 30,
      ingredients: ['brown lentils, rinsed', 'Salt, to taste'],
    });
  });

  it("adds the photo's absolute URL for Home's cards", () => {
    const summary = toSummary({ ...ROW, image_path: 'uploads/soup.jpg' }, SUPABASE);
    expect(summary.image).toBe(
      `${SUPABASE}/storage/v1/object/public/recipe-photos/uploads/soup.jpg`,
    );
  });

  it('has no photo without a path', () => {
    expect(toSummary({ ...ROW, image_path: null }, SUPABASE).image).toBeUndefined();
  });
});

describe('RecipeStore', () => {
  let store: RecipeStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CONFIG, useValue: { url: SUPABASE, anonKey: 'test-anon-key' } },
      ],
    });
    store = TestBed.inject(RecipeStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads one recipe by slug with the anon key', async () => {
    const recipe = firstValueFrom(store.get('test-soup'));
    const req = http.expectOne((r) => r.url.startsWith(`${SUPABASE}/rest/v1/recipes?`));
    expect(req.request.url).toContain('&slug=eq.test-soup');
    expect(req.request.url).toContain('recipe_ingredients(');
    expect(req.request.headers.get('apikey')).toBe('test-anon-key');
    req.flush([ROW]);
    expect((await recipe)?.name).toBe('Test soup');
  });

  it('answers null for a slug no recipe has', async () => {
    const recipe = firstValueFrom(store.get('nope'));
    http.expectOne((r) => r.url.endsWith('&slug=eq.nope')).flush([]);
    expect(await recipe).toBeNull();
  });

  it('hands the service worker the URLs the app requests', () => {
    const sync = store.offlineSync();
    expect(sync.headers).toEqual({ apikey: 'test-anon-key' });
    expect(sync.listUrl).toBe(store.listRequest().url);
    expect(sync.photoBase).toBe(`${SUPABASE}/storage/v1/object/public/recipe-photos/`);

    store.get('test-soup').subscribe();
    const req = http.expectOne(() => true);
    expect(req.request.url).toBe(sync.recipeUrl.replace('__SLUG__', 'test-soup'));
    req.flush([]);
  });
});
