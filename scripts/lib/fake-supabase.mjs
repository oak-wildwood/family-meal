// A stand-in for Supabase's REST API that serves the recipe files in public/recipes/,
// shaped the way PostgREST returns the `recipes` table with its lines and steps
// embedded. The SSR check uses it when no database is configured (CI has none), so
// it still renders every page through the real server and the real RecipeStore.
//
// It answers only what RecipeStore asks: GET /rest/v1/recipes, filtered with
// `slug=eq.<slug>` or sorted with `order=name.asc`. Rows match what
// scripts/import-recipes.mjs loads into the local database.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';

const RECIPES_DIR = 'public/recipes';

/** One recipe file as a `recipes` row. */
export function toRow(r) {
  return {
    slug: r.slug,
    name: r.name,
    description: r.description,
    servings: r.servings,
    prep_minutes: r.prepMinutes,
    cook_minutes: r.cookMinutes,
    total_minutes: r.totalMinutes,
    category: r.category ?? null,
    tags: r.tags ?? [],
    image_path: r.image ? basename(r.image) : null,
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
      scale_min: i.scale?.min ?? null,
    })),
    recipe_steps: r.steps.map((s, index) => ({
      position: index + 1,
      title: s.title ?? null,
      text: s.text,
      timer_minutes: s.timerMinutes ?? null,
    })),
  };
}

function loadRows() {
  return readdirSync(RECIPES_DIR)
    .filter((name) => name.endsWith('.json') && name !== 'index.json')
    .map((name) => toRow(JSON.parse(readFileSync(`${RECIPES_DIR}/${name}`, 'utf8'))));
}

/** Starts the stand-in on a free port. Resolves to `{ url, anonKey, close }`. */
export async function startFakeSupabase() {
  const rows = loadRows();
  const anonKey = 'fake-anon-key';
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET' || url.pathname !== '/rest/v1/recipes') {
      return send(404, { message: `not handled: ${req.method} ${url.pathname}` });
    }
    if (req.headers['apikey'] !== anonKey) return send(401, { message: 'missing or wrong apikey' });
    let result = rows;
    const slug = url.searchParams.get('slug');
    if (slug) result = result.filter((r) => `eq.${r.slug}` === slug);
    if (url.searchParams.get('order') === 'name.asc') {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    }
    send(200, result);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    anonKey,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
