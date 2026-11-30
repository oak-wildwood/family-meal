/**
 * Reads a schema.org `Recipe` from a page's JSON-LD: the same data AnyList imports, and
 * the most reliable recipe data a page has. Handles a bare object, an array, `@graph`,
 * `@type` given as an array, and steps as strings, `HowToStep`s or `HowToSection`s.
 */

/** A recipe as read from a page or from pasted text, before it becomes a draft. */
export interface ImportedRecipe {
  name: string;
  description: string | null;
  /** One string per line, as the page wrote it. */
  ingredients: string[];
  steps: { title?: string; text: string }[];
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  category: string | null;
}

type Json = Record<string, unknown>;

const SCRIPT =
  /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;

/** The page's first usable Recipe, or null when it has none. */
export function extractRecipe(html: string): ImportedRecipe | null {
  for (const match of html.matchAll(SCRIPT)) {
    const data = parseJson(match[1].trim());
    if (data === undefined) continue;
    for (const node of nodes(data)) {
      if (!isRecipe(node)) continue;
      const recipe = toImported(node);
      if (recipe) return recipe;
    }
  }
  return null;
}

/** The script's JSON, trying it entity-decoded only when it doesn't parse as written. */
function parseJson(raw: string): unknown {
  for (const candidate of [raw.replace(/^<!--|-->$/g, ''), decodeEntities(raw)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next form
    }
  }
  return undefined;
}

/** Every object in a JSON-LD value, looking inside arrays, `@graph` and `mainEntity`. */
function* nodes(value: unknown, depth = 0): Generator<Json> {
  if (depth > 6 || value == null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) yield* nodes(item, depth + 1);
    return;
  }
  const obj = value as Json;
  yield obj;
  if (obj['@graph']) yield* nodes(obj['@graph'], depth + 1);
  if (obj['mainEntity']) yield* nodes(obj['mainEntity'], depth + 1);
}

function isRecipe(node: Json): boolean {
  const type = node['@type'];
  const types = Array.isArray(type) ? type : [type];
  return types.some((t) => typeof t === 'string' && /(^|[/:])Recipe$/.test(t));
}

function toImported(node: Json): ImportedRecipe | null {
  const name = text(node['name']);
  const ingredients = list(node['recipeIngredient'] ?? node['ingredients'])
    .map(text)
    .filter((line): line is string => !!line);
  const steps = instructions(node['recipeInstructions']);
  if (!name || ingredients.length === 0 || steps.length === 0) return null;
  const prep = minutes(node['prepTime']);
  const cook = minutes(node['cookTime']);
  return {
    name,
    description: text(node['description']),
    ingredients,
    steps,
    servings: servings(node['recipeYield']),
    prepMinutes: prep,
    cookMinutes: cook,
    totalMinutes: minutes(node['totalTime']) ?? (prep != null && cook != null ? prep + cook : null),
    category: list(node['recipeCategory']).map(text).find(Boolean) ?? null,
  };
}

function instructions(value: unknown): ImportedRecipe['steps'] {
  const steps: ImportedRecipe['steps'] = [];
  const walk = (v: unknown, depth: number): void => {
    if (depth > 4 || v == null) return;
    if (typeof v === 'string') {
      // One string holding every step: split on line breaks, or keep it as one step.
      const lines = stripHtml(v)
        .split(/\n+/)
        .map((l) => l.replace(/^\s*(\d+[.)]|step \d+[:.]?)\s*/i, '').trim())
        .filter(Boolean);
      for (const line of lines) steps.push({ text: line });
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) walk(item, depth + 1);
      return;
    }
    if (typeof v === 'object') {
      const obj = v as Json;
      if (obj['itemListElement']) {
        walk(obj['itemListElement'], depth + 1);
        return;
      }
      const body = text(obj['text']) ?? text(obj['description']);
      const title = text(obj['name']);
      if (body) {
        // Many sites repeat the text as the name; only a short, different name is a title.
        const isTitle =
          title &&
          title !== body &&
          !body.startsWith(title.replace(/\.{3}|…$/, '')) &&
          title.length <= 60;
        steps.push({ text: body, ...(isTitle ? { title } : {}) });
      } else if (title) {
        steps.push({ text: title });
      }
    }
  };
  walk(value, 0);
  return steps;
}

/** ISO 8601 duration ("PT1H30M", "P0DT0H20M") to whole minutes, or null. */
export function minutes(value: unknown): number | null {
  const v = text(value);
  if (!v) return null;
  const m = v.match(
    /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i,
  );
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [, d, h, min, s] = m.map((x) => Number(x ?? 0));
  const total = Math.round(d * 1440 + h * 60 + min + s / 60);
  return Number.isFinite(total) && total >= 0 ? total : null;
}

/** "4", "4 servings", "Serves 4-6", ["4", "4 bowls"] to the first whole number. */
export function servings(value: unknown): number | null {
  for (const item of list(value)) {
    if (typeof item === 'number' && item > 0) return Math.round(item);
    const m = text(item)?.match(/\d+/);
    if (m && Number(m[0]) > 0) return Number(m[0]);
  }
  return null;
}

function list(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Trimmed plain text, or null for anything empty or not text. */
function text(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return null;
  const t = stripHtml(value)
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  return t || null;
}

function stripHtml(value: string): string {
  return decodeEntities(value.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  deg: '°',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1] === 'x' || code[1] === 'X'
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/**
 * The page's main photo, as an absolute http(s) URL: the Recipe's own `image` first (the
 * one AnyList and search engines show), then the page's `og:image` or `twitter:image`.
 * Null when the page names none. The importer copies it into storage; it is never hotlinked.
 */
export function extractPhotoUrl(html: string, pageUrl: string): string | null {
  const byId = new Map<string, Json>();
  const recipes: Json[] = [];
  for (const match of html.matchAll(SCRIPT)) {
    const data = parseJson(match[1].trim());
    if (data === undefined) continue;
    for (const node of nodes(data)) {
      if (typeof node['@id'] === 'string') byId.set(node['@id'], node);
      if (isRecipe(node)) recipes.push(node);
    }
  }
  for (const recipe of recipes) {
    const found = bestImage(recipe['image'], byId);
    const url = found && absolute(found, pageUrl);
    if (url) return url;
  }
  for (const name of ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']) {
    const content = metaContent(html, name);
    const url = content && absolute(content, pageUrl);
    if (url) return url;
  }
  return null;
}

/**
 * One URL from a schema.org `image`: a URL, an `ImageObject`, a reference to one by `@id`,
 * or a list of any of these. From a list it takes the widest `ImageObject`, or else the
 * first URL without a WordPress size suffix ("-300x200"), which is the full-size upload.
 */
function bestImage(value: unknown, byId: ReadonlyMap<string, Json>): string | null {
  const candidates: { url: string; width: number }[] = [];
  for (const item of list(value).slice(0, 20)) {
    let entry: unknown = item;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const ref = (entry as Json)['@id'];
      if (typeof ref === 'string' && !('url' in entry) && !('contentUrl' in entry))
        entry = byId.get(ref) ?? entry;
    }
    if (typeof entry === 'string') {
      candidates.push({ url: entry.trim(), width: 0 });
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Json;
      const url = obj['url'] ?? obj['contentUrl'];
      if (typeof url === 'string')
        candidates.push({ url: url.trim(), width: Number(obj['width']) || 0 });
    }
  }
  const usable = candidates.filter((c) => c.url);
  if (usable.length === 0) return null;
  const widest = usable.reduce((a, b) => (b.width > a.width ? b : a));
  if (widest.width > 0) return widest.url;
  return usable.find((c) => !/-\d{2,4}x\d{2,4}\.\w+(\?|$)/.test(c.url))?.url ?? usable[0].url;
}

/** A `<meta property|name="...">` tag's content, whichever order its attributes come in. */
function metaContent(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']*)["']/i)?.[1];
    if (!key || !new RegExp(`^${escaped}$`, 'i').test(key.trim())) continue;
    const content = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1];
    if (content?.trim()) return decodeEntities(content.trim());
  }
  return null;
}

/** An http(s) URL resolved against the page, or null. */
function absolute(raw: string, base: string): string | null {
  try {
    const url = new URL(decodeEntities(raw), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
