import type { ImportResult } from '@shared/drafts/import-result';
import type { DraftContent, DraftOriginal, SourceKind } from '@shared/drafts/draft.model';
import { ownRecipePath } from '@shared/share/shared-link';
import { splitStepTitle } from '@shared/drafts/step-title';
import { guessIngredientName } from './ingredient-name';
import { isPageControl, splitIngredientLine } from './ingredient-line';
import { parsePastedRecipe } from './pasted-text';
import { PhotoFile, copyPhoto, removePhoto } from './photo';
import { ImportedRecipe, extractPhotoUrl, extractRecipe } from './recipe-ld';
import { FetchedPage, SafeFetchError } from './safe-fetch';
import { isGoogleShareLink } from './share-link';

/**
 * `POST /api/import` (#66): turns a shared or pasted link, or pasted recipe text, into a
 * private draft. Each answer maps to one of the design's import states.
 *
 * It acts as the signed-in owner: the caller's token is checked with Supabase Auth, and
 * every database call is made with that same token, so row-level security decides what
 * it can read and write. It never holds the service-role key.
 */

export type { ImportResult };

export type ImportRequest = { url: string; text?: undefined } | { text: string; url?: string };

export interface ImportDeps {
  supabaseUrl: string;
  anonKey: string;
  /** Origins whose /recipes/<slug> links are this site's own recipes. */
  siteOrigins: readonly string[];
  fetchPage: (url: string) => Promise<FetchedPage>;
  /** Where a share.google link points, or null when it doesn't say. */
  resolveShareLink: (url: string) => Promise<string | null>;
  /** For the recipe's photo, with the same guards as `fetchPage`. */
  fetchFile: (url: string) => Promise<PhotoFile>;
  /**
   * A Claude card's rendered text, read by headless Chromium (api/claude-card.mjs), or
   * null when it can't be read. Absent where that function doesn't run, such as `ng serve`.
   */
  readClaudeCard?: (url: string) => Promise<string | null>;
  /** For Supabase. `fetch` in production, a fake in tests. */
  fetch: typeof fetch;
}

export interface HttpAnswer {
  status: number;
  body: ImportResult | { error: string; message: string };
}

const MAX_URL = 2048;
const MAX_TEXT = 50_000;
const TRACKING = /^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|igshid|ref|ref_src)$/i;

export async function handleImport(
  body: unknown,
  authorization: string | undefined,
  deps: ImportDeps,
): Promise<HttpAnswer> {
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = token ? await currentUser(token, deps) : null;
  if (!token || !user) return error(401, 'signed_out', 'Sign in to import recipes.');

  const input = readBody(body);
  if (!input) return error(400, 'bad_request', 'Send a link (url) or recipe text (text).');

  const db = new OwnerDb(token, deps);
  try {
    let url: { fetch: string; key: string } | null = null;
    if (input.url !== undefined) {
      url = await realLink(cleanUrl(input.url), deps);
      if (!url) return error(400, 'bad_url', 'That isn’t a web link.');
      const own = ownRecipePath(url.fetch, deps.siteOrigins);
      if (own) return ok({ result: 'own_recipe', path: own });
      const earlier = await db.findImport(url.key, isClaudeCard(url.fetch));
      if (earlier) return ok(earlier);
    }
    const kind: SourceKind = url ? (isClaudeCard(url.fetch) ? 'claude-card' : 'site') : 'pasted';

    let recipe: ImportedRecipe | null;
    let photoUrl: string | null = null;
    if (input.text !== undefined) {
      recipe = parsePastedRecipe(input.text);
      if (!recipe) return ok({ result: 'unreadable_text' });
    } else {
      // A card renders in the browser, so a plain fetch finds no recipe on its page.
      const card = kind === 'claude-card' ? claudeCardUrl(url!.fetch) : null;
      const cardText = card && deps.readClaudeCard && (await readCard(card, deps.readClaudeCard));
      recipe = cardText ? parsePastedRecipe(cardText) : null;
    }
    if (!recipe) {
      let page: FetchedPage;
      try {
        page = await deps.fetchPage(url!.fetch);
      } catch (e) {
        if (
          e instanceof SafeFetchError &&
          (e.reason === 'bad_url' || e.reason === 'forbidden_address')
        ) {
          return error(400, 'bad_url', e.message);
        }
        return ok({
          result: 'blocked',
          message: e instanceof Error ? e.message : 'The page didn’t load',
        });
      }
      recipe = extractRecipe(page.body);
      if (!recipe) return ok({ result: 'no_recipe' });
      // A Claude card's page image is the card's, not a photo of the dish.
      if (kind === 'site') photoUrl = extractPhotoUrl(page.body, page.url);
    }

    const names = await db.ingredientNames();
    const draft = toDraft(recipe, names);
    const imagePath = photoUrl && (await copyPhoto(photoUrl, token, deps));
    if (imagePath) draft.content.imagePath = imagePath;
    const basedOn = kind === 'claude-card' ? 'Claude' : kind === 'site' ? url!.key : null;
    const created = await db.insertDraft({
      source_kind: kind,
      source_url: url?.key ?? null,
      based_on: basedOn,
      original: draft.original,
      content: draft.content,
    });
    if (created === 'conflict' && imagePath) await removePhoto(imagePath, token, deps);
    if (created === 'conflict') {
      // Imported by another tab a moment ago.
      return ok(
        (await db.findImport(url!.key, kind === 'claude-card')) ?? {
          result: 'already_imported',
          draftId: null,
          slug: null,
        },
      );
    }
    return ok({ result: 'created', draftId: created });
  } catch (e) {
    console.error('import failed', e);
    return error(502, 'unavailable', 'Drafts are unavailable right now. Try again in a minute.');
  }
}

/** The draft's working copy and its untouched original. The rewrite starts as the copy. */
export function toDraft(
  recipe: ImportedRecipe,
  names: readonly string[],
): { content: DraftContent; original: DraftOriginal } {
  // A step with no title of its own may lead with one ("Make the sauce: Whisk…").
  const steps = recipe.steps
    .map((s) => (s.title ? s : splitStepTitle(s.text)))
    .map((s) => ({
      ...(s.title && { title: s.title }),
      text: s.text,
      original: s.text,
      writtenByOwner: false,
    }));
  return {
    original: { description: recipe.description, steps: steps.map((s) => s.text) },
    content: {
      name: recipe.name,
      description: recipe.description ?? '',
      servings: recipe.servings,
      prepMinutes: recipe.prepMinutes,
      cookMinutes: recipe.cookMinutes,
      totalMinutes: recipe.totalMinutes,
      category: recipe.category,
      tags: [],
      ingredients: recipe.ingredients
        .filter((line) => !isPageControl(line))
        .map((line) => {
          const split = splitIngredientLine(line);
          const guess = guessIngredientName(split.item, names);
          return {
            ...(split.qty !== undefined && { qty: split.qty }),
            ...(split.unit && { unit: split.unit }),
            item: split.item,
            original: line,
            ingredientName: guess.name,
            confirmed: split.sure && guess.sure,
          };
        }),
      steps,
      imagePath: null,
      notes: [],
    },
  };
}

/**
 * The link to fetch (no fragment, no tracking parameters) and the key it is stored
 * under (the same, with a lowercase host and no trailing slash), so the same recipe
 * shared twice is found the second time.
 */
export function cleanUrl(raw: string): { fetch: string; key: string } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()])
    if (TRACKING.test(key)) url.searchParams.delete(key);
  const fetch = url.href;
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return { fetch, key: url.href };
}

/**
 * The page a share.google link points to, or the link itself for any other. When Google
 * doesn't answer, the share link is kept: the import can still load the page through it.
 */
async function realLink(
  link: ReturnType<typeof cleanUrl>,
  deps: ImportDeps,
): Promise<ReturnType<typeof cleanUrl>> {
  if (!link || !isGoogleShareLink(link.fetch)) return link;
  try {
    const target = await deps.resolveShareLink(link.fetch);
    return (target && cleanUrl(target)) || link;
  } catch (e) {
    console.error('resolving a share.google link failed', e);
    return link;
  }
}

/**
 * A card's canonical link (no /embed, query or fragment), or null for any other Claude link.
 * api/claude-card.mjs accepts only this form; keep its CARD pattern in step.
 */
export function claudeCardUrl(url: string): string | null {
  const id = url.match(
    /^https:\/\/claude\.ai\/public\/artifacts\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/embed)?\/?(?:[?#].*)?$/i,
  )?.[1];
  return id ? `https://claude.ai/public/artifacts/${id.toLowerCase()}` : null;
}

async function readCard(
  url: string,
  read: (url: string) => Promise<string | null>,
): Promise<string | null> {
  try {
    return await read(url);
  } catch (e) {
    console.error('reading a Claude card failed', e);
    return null;
  }
}

/** A Claude recipe card share link. Credited as "Claude", never by its link. */
export function isClaudeCard(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'claude.ai' || host.endsWith('.claude.ai');
  } catch {
    return false;
  }
}

function readBody(body: unknown): ImportRequest | null {
  if (!body || typeof body !== 'object') return null;
  const { url, text } = body as Record<string, unknown>;
  if (typeof text === 'string') {
    if (!text.trim() || text.length > MAX_TEXT) return null;
    if (url !== undefined && (typeof url !== 'string' || url.length > MAX_URL)) return null;
    return { text, ...(typeof url === 'string' && url.trim() && { url }) };
  }
  if (typeof url === 'string' && url.trim() && url.length <= MAX_URL) return { url };
  return null;
}

async function currentUser(token: string, deps: ImportDeps): Promise<{ id: string } | null> {
  try {
    const res = await deps.fetch(`${deps.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: deps.anonKey, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    return user.id ? { id: user.id } : null;
  } catch {
    return null;
  }
}

/** Supabase REST as the signed-in owner. */
class OwnerDb {
  constructor(
    private readonly token: string,
    private readonly deps: ImportDeps,
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { apikey: this.deps.anonKey, Authorization: `Bearer ${this.token}`, ...extra };
  }

  private async get<T>(path: string): Promise<T> {
    const res = await this.deps.fetch(`${this.deps.supabaseUrl}/rest/v1/${path}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`Supabase answered ${res.status} for ${path.split('?')[0]}`);
    return (await res.json()) as T;
  }

  /** An earlier import of this link: a draft (maybe published), or a recipe based on it. */
  async findImport(key: string, card: boolean): Promise<ImportResult | null> {
    const q = encodeURIComponent(key);
    const [draft] = await this.get<{ id: string; published: { slug: string } | null }[]>(
      `recipe_drafts?select=id,published:recipes!published_recipe_id(slug)&source_url=eq.${q}&limit=1`,
    );
    if (draft)
      return { result: 'already_imported', draftId: draft.id, slug: draft.published?.slug ?? null };
    if (card) return null;
    const [recipe] = await this.get<{ slug: string }[]>(
      `recipes?select=slug&based_on=eq.${q}&limit=1`,
    );
    return recipe ? { result: 'already_imported', draftId: null, slug: recipe.slug } : null;
  }

  /**
   * The standard names of the caller's household (ADR 0007), or none outside one. The
   * household comes from my_household_id(), the same one publish_draft writes to.
   */
  async ingredientNames(): Promise<string[]> {
    const res = await this.deps.fetch(`${this.deps.supabaseUrl}/rest/v1/rpc/my_household_id`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: '{}',
    });
    if (!res.ok) throw new Error(`Supabase answered ${res.status} for rpc/my_household_id`);
    const household = (await res.json()) as string | null;
    if (!household) return [];
    const rows = await this.get<{ name: string }[]>(
      `ingredients?select=name&household_id=eq.${encodeURIComponent(household)}&order=name.asc`,
    );
    return rows.map((r) => r.name);
  }

  /** The new draft's id, or 'conflict' when this link was imported in the meantime. */
  async insertDraft(row: Record<string, unknown>): Promise<string | 'conflict'> {
    const res = await this.deps.fetch(`${this.deps.supabaseUrl}/rest/v1/recipe_drafts?select=id`, {
      method: 'POST',
      headers: this.headers({
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      }),
      body: JSON.stringify(row),
    });
    if (res.status === 409) return 'conflict';
    if (!res.ok) throw new Error(`Supabase answered ${res.status} creating a draft`);
    const [created] = (await res.json()) as { id: string }[];
    return created.id;
  }
}

function ok(body: ImportResult): HttpAnswer {
  return { status: 200, body };
}

function error(status: number, code: string, message: string): HttpAnswer {
  return { status, body: { error: code, message } };
}
