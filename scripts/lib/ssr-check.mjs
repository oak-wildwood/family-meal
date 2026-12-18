// Checks recipe pages the way AnyList sees them: the HTML a running SSR server sends,
// no JavaScript (ADR 0002). Shared by check-recipe.mjs and check-all-recipes.mjs.
//
// Where the recipes come from, first match wins:
//   --local                                 the local Supabase stack (`supabase start`)
//   SUPABASE_URL and SUPABASE_ANON_KEY      that project
//   neither, and no --server                a stand-in serving public/recipes/*.json
//
// Which server is checked:
//   --server <url>    a running server, such as the deployed site
//   otherwise         the built server (dist/), started here against the recipes above
//
// With --server and no database, the recipes are the ones Home links to, and the
// JSON-LD is checked on its own terms instead of against the database row.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { startFakeSupabase } from './fake-supabase.mjs';

const SERVER_ENTRY = 'dist/family-meal/server/server.mjs';
const SELECT = [
  'slug,name,image_path',
  'recipe_ingredients(position)',
  'recipe_steps(position)',
].join(',');
// A proxy or CDN adds headers like this one. If Angular isn't told to trust it, it
// quietly renders on the client instead, and the JSON-LD disappears.
const PROXY_HEADERS = { 'X-Forwarded-For': '203.0.113.10' };

export function parseArgs(argv) {
  const opts = { slugs: [], server: undefined, local: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--server') opts.server = argv[++i]?.replace(/\/+$/, '');
    else if (argv[i] === '--local') opts.local = true;
    else if (argv[i].startsWith('--')) throw new Error(`unknown option ${argv[i]}`);
    else opts.slugs.push(argv[i]);
  }
  if (opts.server === '') throw new Error('--server needs a URL');
  return opts;
}

/** Runs the checks and returns the process exit code. `all` also checks Home and an unknown slug. */
export async function run(opts, { all }) {
  const cleanup = [];
  try {
    const db = await openDatabase(opts, cleanup);
    const server = opts.server ?? (await startServer(db, cleanup));
    console.log(`Server: ${server}`);
    console.log(`Recipes: ${db ? db.label : 'the ones Home links to (no database given)'}`);

    const rows = db ? await listRows(db) : null;
    const home = await get(`${server}/`);
    const linked = [...home.text.matchAll(/href="\/recipes\/([a-z0-9-]+)"/g)].map((m) => m[1]);
    const known = rows ? rows.map((r) => r.slug) : [...new Set(linked)];

    const failures = [];
    if (all) {
      if (home.status !== 200) failures.push(`Home answered ${home.status}`);
      for (const slug of known) {
        if (!linked.includes(slug)) failures.push(`Home does not link to ${slug}`);
      }
      const unknown = await get(`${server}/recipes/no-such-recipe-check`);
      if (unknown.status < 300 || unknown.status >= 400) {
        failures.push(`an unknown slug answered ${unknown.status}, expected a redirect Home`);
      }
      for (const f of failures) console.error(`FAIL: ${f}`);
    }

    const slugs = opts.slugs.length ? opts.slugs : known;
    if (!slugs.length) {
      console.error('FAIL: no recipes to check');
      return 1;
    }
    let failed = 0;
    for (const slug of slugs) {
      const row = rows?.find((r) => r.slug === slug);
      if (rows && !row) {
        console.error(`FAIL: ${slug} is not in the database`);
        failed++;
        continue;
      }
      if (!(await checkRecipe(server, slug, row, db))) failed++;
    }
    if (all || slugs.length > 1) {
      console.log(`${slugs.length - failed}/${slugs.length} recipes pass`);
    }
    return failed || failures.length ? 1 : 0;
  } finally {
    for (const stop of cleanup.reverse()) await stop();
  }
}

async function openDatabase(opts, cleanup) {
  if (opts.local) {
    const { url, anonKey } = localStack();
    return { url, anonKey, label: `the local Supabase stack (${url})` };
  }
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (url && anonKey) return { url, anonKey, label: `the database at ${url}` };
  if (opts.server) return null;
  const fake = await startFakeSupabase();
  cleanup.push(fake.close);
  return { ...fake, label: 'public/recipes/*.json, through a stand-in for the database' };
}

/** Reads the local stack's URL and anon key from `supabase status`, without printing them. */
function localStack() {
  const result = spawnSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('`supabase status` failed. Is the local stack running?');
  const status = JSON.parse(result.stdout);
  const url = status.API_URL;
  const anonKey = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
  if (!url || !anonKey)
    throw new Error('`supabase status` did not report an API URL and anon key.');
  return { url, anonKey };
}

async function listRows(db) {
  const res = await fetch(`${db.url}/rest/v1/recipes?select=${SELECT}&order=name.asc`, {
    headers: { apikey: db.anonKey },
  });
  if (!res.ok) throw new Error(`listing recipes failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function startServer(db, cleanup) {
  if (!existsSync(SERVER_ENTRY))
    throw new Error(`${SERVER_ENTRY} not found. Run npx ng build first.`);
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env: {
      ...process.env,
      PORT: String(port),
      SUPABASE_URL: db.url,
      SUPABASE_ANON_KEY: db.anonKey,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  cleanup.push(async () => {
    child.kill();
    await new Promise((resolve) =>
      child.exitCode !== null ? resolve() : child.once('exit', resolve),
    );
  });
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`the server exited with code ${child.exitCode}`);
    try {
      await fetch(`${url}/manifest.webmanifest`);
      return url;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error('the server did not start within 30 seconds');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function get(url) {
  const res = await fetch(url, { headers: PROXY_HEADERS, redirect: 'manual' });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

/** Checks one recipe page and its cook mode. Prints what AnyList will read. */
async function checkRecipe(server, slug, row, db) {
  const failures = [];
  const check = (ok, message) => ok || failures.push(message);

  const page = await get(`${server}/recipes/${slug}`);
  check(page.status === 200, `the page answered ${page.status}`);
  const blocks = jsonLdBlocks(page.text);
  check(blocks.length === 1, `expected 1 JSON-LD block, found ${blocks.length}`);
  const raw = blocks[0] ?? '{}';
  check(!raw.includes('<'), 'raw < inside the JSON-LD block');

  let ld = {};
  try {
    ld = JSON.parse(raw);
  } catch {
    failures.push('the JSON-LD block is not valid JSON');
  }
  const lines = ld.recipeIngredient ?? [];
  const steps = ld.recipeInstructions ?? [];
  check(ld['@type'] === 'Recipe', `@type is ${ld['@type']}`);
  check(
    lines.length > 0 && lines.every((l) => typeof l === 'string' && l),
    'ingredient lines missing or not strings',
  );
  check(
    steps.length > 0 && steps.every((s) => s['@type'] === 'HowToStep' && s.text),
    'steps missing, or one is not a HowToStep',
  );
  // Scaling amounts ({butter}, {~1 cup}) are filled in before the page is sent.
  const braces = steps.find((s) =>
    /\{(~?\s*\d|[a-z][a-z0-9-]*(\s*\*[^{}]*)?\})/.test(s.text ?? ''),
  );
  check(!braces, `a step still has a scaling amount in braces: ${braces?.text}`);
  // A template error still sends a 200 with the JSON-LD in the head, but an empty page.
  const rendered = page.text.match(/class="[^"]*\bstep-text\b/g)?.length ?? 0;
  check(
    rendered === steps.length,
    `the page shows ${rendered} steps, the JSON-LD has ${steps.length}`,
  );
  if (row) {
    check(ld.name === row.name, 'name differs from the database');
    check(
      lines.length === row.recipe_ingredients.length,
      `${lines.length} ingredient lines, the database has ${row.recipe_ingredients.length}`,
    );
    check(
      steps.length === row.recipe_steps.length,
      `${steps.length} steps, the database has ${row.recipe_steps.length}`,
    );
  }
  for (const key of ['prepTime', 'cookTime', 'totalTime']) {
    check(/^PT(\d+H)?(\d+M)?$/.test(ld[key] ?? ''), `${key} is ${ld[key]}, not ISO 8601`);
  }
  if (row?.image_path || ld.image) {
    // The local stack serves photos over http; everywhere else they must be https.
    const local = db && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(db.url);
    const pattern = local ? /^https?:\/\// : /^https:\/\//;
    check(pattern.test(ld.image ?? ''), `image is ${ld.image}, not an absolute https URL`);
  }
  check(/<meta name="robots" content="noindex"/.test(page.text), 'noindex meta missing');
  check(
    /noindex/.test(page.headers.get('x-robots-tag') ?? ''),
    'X-Robots-Tag: noindex header missing',
  );
  // Vercel's CDN consumes s-maxage and strips it from the response it sends on, so behind
  // Vercel the evidence that the page is CDN-cacheable is its own cache header instead.
  const vercelCache = page.headers.get('x-vercel-cache');
  check(
    /s-maxage=\d+/.test(page.headers.get('cache-control') ?? '') ||
      /^(HIT|MISS|STALE|PRERENDER|REVALIDATED)$/.test(vercelCache ?? ''),
    `Cache-Control is "${page.headers.get('cache-control')}" and X-Vercel-Cache is ` +
      `"${vercelCache}": not cacheable by a CDN`,
  );

  const cook = await get(`${server}/recipes/${slug}/cook`);
  check(cook.status === 200, `cook mode answered ${cook.status}`);
  check(jsonLdBlocks(cook.text).length === 1, 'cook mode has no JSON-LD block');

  console.log(
    `${ld.name}: ${ld.recipeYield}, prep ${ld.prepTime}, cook ${ld.cookTime}, total ${ld.totalTime}`,
  );
  console.log('Ingredient lines as AnyList will read them:');
  for (const line of lines) console.log(`  - ${line}`);
  console.log(`Steps: ${steps.length}${ld.image ? `, image ${ld.image}` : ', no image'}`);

  if (failures.length) {
    for (const f of failures) console.error(`FAIL: ${slug}: ${f}`);
    return false;
  }
  console.log('OK');
  return true;
}

function jsonLdBlocks(html) {
  return [
    ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ].map((m) => m[1]);
}
