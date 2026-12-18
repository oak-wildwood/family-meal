import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthService } from '@shared/auth/auth.service';
import { PHOTO_BUCKET } from '@shared/recipes/recipe-store';
import { REFRESH_PATH } from '@shared/refresh-path';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { progressOf } from '@shared/drafts/draft-progress';
import { linkedContent, plainContent } from '@shared/drafts/draft-scaling';
import {
  Draft,
  DraftContent,
  DraftOriginal,
  DraftSummary,
  SourceKind,
} from '@shared/drafts/draft.model';

/** A `recipe_drafts` row as PostgREST returns it, with the published recipe's slug embedded. */
export interface DraftRow {
  id: string;
  source_kind: SourceKind;
  source_url: string | null;
  based_on: string | null;
  original: DraftOriginal;
  content: DraftContent;
  published_recipe_id: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  published?: { slug: string } | null;
  edits?: { slug: string } | null;
}

/** A published recipe, as the import and publish screens name it. */
export interface PublishedRecipe {
  slug: string;
  name: string;
  /** The day it went public, YYYY-MM-DD. */
  publishedAt: string;
}

const DRAFT_SELECT =
  'id,source_kind,source_url,based_on,original,content,published_recipe_id,published_at,created_at,updated_at,' +
  'published:recipes!published_recipe_id(slug),edits:recipes!edits_recipe_id(slug)';

export function toDraft(row: DraftRow): Draft {
  return {
    id: row.id,
    sourceKind: row.source_kind,
    sourceUrl: row.source_url,
    basedOn: row.based_on,
    original: row.original ?? {},
    // A draft opened from a recipe has amounts in braces; the editor shows words.
    content: plainContent(row.content),
    publishedSlug: row.published?.slug ?? null,
    editsSlug: row.edits?.slug ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toDraftSummary(row: DraftRow): DraftSummary {
  return summaryOf(toDraft(row));
}

/** One row of the drafts list for a draft already loaded. */
export function summaryOf(draft: Draft): DraftSummary {
  return {
    id: draft.id,
    name: draft.content.name,
    sourceKind: draft.sourceKind,
    sourceUrl: draft.sourceUrl,
    createdAt: draft.createdAt,
    progress: progressOf(draft),
  };
}

/**
 * The owner's drafts (#65), over Supabase's REST API with the owner's token, so
 * row-level security decides what each call can see and change. Nothing here caches:
 * a draft is private, and the service worker never stores authenticated responses.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly config = inject(SUPABASE_CONFIG);

  private get table(): string {
    return `${this.config.url}/rest/v1/recipe_drafts`;
  }

  /** Drafts not yet published, newest first. */
  async list(): Promise<DraftSummary[]> {
    const rows = await firstValueFrom(
      this.http.get<DraftRow[]>(
        `${this.table}?select=${DRAFT_SELECT}&published_at=is.null&order=created_at.desc`,
        { headers: await this.auth.headers() },
      ),
    );
    return rows.map(toDraftSummary);
  }

  /** The draft, or null when there is none with this id (or it isn't the owner's). */
  async get(id: string): Promise<Draft | null> {
    const [row] = await firstValueFrom(
      this.http.get<DraftRow[]>(
        `${this.table}?select=${DRAFT_SELECT}&id=eq.${encodeURIComponent(id)}`,
        {
          headers: await this.auth.headers(),
        },
      ),
    );
    return row ? toDraft(row) : null;
  }

  /** Replaces the working copy. The original never changes (the database refuses it). */
  async save(id: string, content: DraftContent): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${this.table}?id=eq.${encodeURIComponent(id)}`,
        { content },
        { headers: { ...(await this.auth.headers()), Prefer: 'return=minimal' } },
      ),
    );
  }

  /**
   * Stores a photo the owner chose (a JPEG from preparePhoto) in the `recipe-photos` bucket
   * and hands back its path, for the draft's `imagePath`.
   */
  async uploadPhoto(photo: Blob): Promise<string> {
    const path = `uploads/${crypto.randomUUID()}.jpg`;
    await firstValueFrom(
      this.http.post(`${this.config.url}/storage/v1/object/${PHOTO_BUCKET}/${path}`, photo, {
        headers: {
          ...(await this.auth.headers()),
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'max-age=31536000',
          'x-upsert': 'false',
        },
      }),
    );
    return path;
  }

  /** Deletes the draft and hands back the row, so the undo toast can put it back. */
  async delete(id: string): Promise<DraftRow | null> {
    const [row] = await firstValueFrom(
      this.http.delete<DraftRow[]>(`${this.table}?id=eq.${encodeURIComponent(id)}`, {
        headers: { ...(await this.auth.headers()), Prefer: 'return=representation' },
      }),
    );
    return row ?? null;
  }

  /**
   * Publishes the draft as a public recipe at /recipes/<slug>, which is permanent from
   * then on. The database checks everything again (copied text, details, a free slug)
   * and writes the recipe in one transaction. Resolves to the slug.
   */
  async publish(id: string, slug: string, content?: DraftContent): Promise<string> {
    let published: string;
    try {
      // With the content, the amounts in its steps become scaling amounts ({butter*1/2})
      // as the recipe goes public.
      if (content) await this.save(id, linkedContent(content));
      published = await firstValueFrom(
        this.http.post<string>(
          this.rpc('publish_draft'),
          { p_draft_id: id, p_slug: slug },
          { headers: await this.auth.headers() },
        ),
      );
    } catch (error) {
      throw toPublishError(error);
    }
    await this.refreshPages(published);
    return published;
  }

  /**
   * Asks the site's server to drop the recipe's cached pages, so the edit shows at once
   * instead of after the CDN's 5 minutes. Best effort: the recipe is published either way.
   */
  private async refreshPages(slug: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http
          .post(REFRESH_PATH, { slug }, { headers: await this.auth.headers() })
          .pipe(timeout(5000)),
      );
    } catch {
      // The cached page expires on its own within minutes.
    }
  }

  /**
   * Opens a published recipe for editing (#28): a draft holding the recipe as it is now, or
   * the edit already open for it. Resolves to the draft's id. Publishing that draft rewrites
   * the recipe in place, keeping its link.
   */
  async editRecipe(slug: string): Promise<string> {
    return firstValueFrom(
      this.http.post<string>(
        this.rpc('edit_recipe'),
        { p_slug: slug },
        { headers: await this.auth.headers() },
      ),
    );
  }

  /**
   * Starts a recipe from a go-to: a draft with the go-to's name, note and grocery items, or
   * the one already open for it. Resolves to the draft's id. Publishing that draft replaces
   * the go-to with the new recipe in the plan, History and Ideas.
   */
  async promoteGoTo(goToId: string): Promise<string> {
    return firstValueFrom(
      this.http.post<string>(
        this.rpc('promote_go_to'),
        { p_go_to_id: goToId },
        { headers: await this.auth.headers() },
      ),
    );
  }

  /** Whether a slug is well formed and free. The publish sheet asks as the owner types. */
  async slugAvailable(slug: string): Promise<boolean> {
    return firstValueFrom(
      this.http.post<boolean>(
        this.rpc('slug_available'),
        { p_slug: slug },
        { headers: await this.auth.headers() },
      ),
    );
  }

  /**
   * A free variant of a taken slug ("lentil-soup-2"), for the publish sheet to offer.
   * Null when none of the first few is free either.
   */
  async freeSlug(slug: string): Promise<string | null> {
    for (let n = 2; n <= 9; n++) {
      const candidate = `${slug.slice(0, 77).replace(/-+$/, '')}-${n}`;
      if (await this.slugAvailable(candidate)) return candidate;
    }
    return null;
  }

  /** A published recipe's name and publish date, for the import and publish screens. */
  async recipeBySlug(slug: string): Promise<PublishedRecipe | null> {
    const [row] = await firstValueFrom(
      this.http.get<{ slug: string; name: string; created_at: string }[]>(
        `${this.config.url}/rest/v1/recipes?select=slug,name,created_at&slug=eq.${encodeURIComponent(slug)}`,
        { headers: await this.auth.headers() },
      ),
    );
    return row
      ? { slug: row.slug, name: row.name, publishedAt: row.created_at.slice(0, 10) }
      : null;
  }

  /** The standard ingredient names, with how many recipe lines use each, most used first. */
  async pantryNames(): Promise<{ name: string; recipes: number }[]> {
    const rows = await firstValueFrom(
      this.http.get<{ name: string; recipe_ingredients: { count: number }[] }[]>(
        `${this.config.url}/rest/v1/ingredients?select=name,recipe_ingredients(count)&order=name`,
        { headers: await this.auth.headers() },
      ),
    );
    return rows
      .map((r) => ({ name: r.name, recipes: r.recipe_ingredients[0]?.count ?? 0 }))
      .sort((a, b) => b.recipes - a.recipes || a.name.localeCompare(b.name));
  }

  /** Every tag the published recipes use, so a draft reuses them instead of near-misses. */
  async knownTags(): Promise<string[]> {
    const rows = await firstValueFrom(
      this.http.get<{ tags: string[] }[]>(`${this.config.url}/rest/v1/recipes?select=tags`, {
        headers: await this.auth.headers(),
      }),
    );
    return [...new Set(rows.flatMap((r) => r.tags))].sort();
  }

  private rpc(name: string): string {
    return `${this.config.url}/rest/v1/rpc/${name}`;
  }

  /** Undo for `delete`: the same id, source and import date, so nothing looks changed. */
  async restore(row: DraftRow): Promise<void> {
    const { published: _published, edits: _edits, updated_at: _updated, ...columns } = row;
    await firstValueFrom(
      this.http.post(this.table, columns, {
        headers: { ...(await this.auth.headers()), Prefer: 'return=minimal' },
      }),
    );
  }
}

/** Why `publish_draft` refused, from its HINT (supabase/migrations/…_publish_draft.sql). */
const REFUSALS = [
  'draft_not_found',
  'already_published',
  'bad_slug',
  'slug_taken',
  'missing_name',
  'missing_description',
  'empty_step',
  'missing_details',
  'unnamed_ingredient',
  'unconfirmed_ingredient',
  'no_ingredients',
  'no_steps',
  'invalid_value',
  'not_owner',
  'not_admin',
] as const;

/** A database refusal, or `unavailable` when publishing failed for another reason. */
export type PublishRefusal = (typeof REFUSALS)[number] | 'unavailable';

/** A refused publish, with a message the publish sheet can show as it is. */
export class PublishError extends Error {
  constructor(
    readonly reason: PublishRefusal,
    message: string,
  ) {
    super(message);
  }
}

/**
 * A slug suggestion from the recipe's name: "Smoky Black-Bean Chili!" → "smoky-black-bean-chili".
 * The owner can edit it on the publish sheet; it is permanent after that.
 */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

function toPublishError(error: unknown): PublishError {
  if (error instanceof HttpErrorResponse) {
    const hint = error.error?.hint as PublishRefusal | undefined;
    if (hint && (REFUSALS as readonly string[]).includes(hint))
      return new PublishError(hint, error.error.message);
    if (error.status === 0)
      return new PublishError('unavailable', 'You’re offline. Publish when you’re connected.');
  }
  return new PublishError('unavailable', 'Publishing failed. Try again in a minute.');
}

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

/**
 * Saves a draft automatically, a moment after the owner stops typing (#61: "saving is
 * automatic"). Only the newest content is sent, and one save runs at a time, so a slow
 * save can't land after a newer one. Create one per open draft with `DraftStore`.
 */
export class Autosave {
  readonly state = signal<SaveState>('saved');
  private pending: DraftContent | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly store: Pick<DraftStore, 'save'>,
    private readonly id: string,
    private readonly delayMs = 800,
  ) {}

  /** Call on every edit. */
  queue(content: DraftContent): void {
    this.pending = content;
    this.state.set('unsaved');
    if (this.timer) clearTimeout(this.timer);
    // A failed background save shows in `state`; nobody awaits this one.
    this.timer = setTimeout(() => this.flush().catch(() => undefined), this.delayMs);
  }

  /**
   * Saves now; call before leaving the draft (Preview, Publish, back). Resolves once the
   * newest edit is stored, including one another caller's save is already sending, and
   * rejects when that save failed (the edit is kept for the next try).
   */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // Two flushes can wait on the same save; the first to resume starts the next one,
    // so keep waiting until no save is running before deciding there's nothing to send.
    while (this.running) await this.running;
    const content = this.pending;
    if (!content) {
      if (this.state() === 'error') throw new Error('The draft could not be saved');
      return;
    }
    this.pending = null;
    this.state.set('saving');
    this.running = this.store
      .save(this.id, content)
      .then(() => {
        if (!this.pending) this.state.set('saved');
      })
      .catch(() => {
        // Keep the edit so the next flush tries it again.
        this.pending ??= content;
        this.state.set('error');
      })
      .finally(() => (this.running = null));
    await this.running;
    if (this.state() === 'error') throw new Error('The draft could not be saved');
  }

  /** Flushes when the component that owns it goes away. */
  bindTo(destroyRef: DestroyRef): this {
    destroyRef.onDestroy(() => this.flush().catch(() => undefined));
    return this;
  }
}
