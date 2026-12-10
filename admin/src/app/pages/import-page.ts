import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { SIGN_IN_PATH } from '@shared/auth/role.guard';
import { DraftImport, ImportError, ImportResult } from '../drafts/draft-import';
import { DraftStore, summaryOf } from '../drafts/draft-store';
import { ImportLink } from '../import/import-link/import-link';
import { IMPORT_STAGES, ImportLinkState, isHttpUrl } from '../import/import-link/import-link.model';
import { PasteRecipe, PastedRecipe } from '../import/paste-recipe/paste-recipe';
import { readShare } from '@shared/share/shared-link';

/** How long each import stage shows before the next, while the server works. */
const STAGE_MS = 1200;

/**
 * `/admin/import`: a shared or pasted link, or pasted recipe text, on its way to a private
 * draft (#68). The share page hands over `url`, `title` and `text` as query params. The
 * screens are the import folder's; this page only decides which state they show.
 */
@Component({
  selector: 'app-import-page',
  imports: [ImportLink, PasteRecipe],
  template: `
    @if (pasting(); as paste) {
      @if (problem(); as message) {
        <p class="notice" role="alert">{{ message }}</p>
      }
      <app-paste-recipe
        [class.embedded]="embedded()"
        [text]="paste.text"
        [source]="paste.source"
        (makeDraft)="importText($event)"
        (back)="leavePasting()"
      />
    } @else {
      @if (problem(); as message) {
        <p class="notice" role="alert">{{ message }}</p>
      }
      <app-import-link
        [class.embedded]="embedded()"
        [state]="state()"
        (importLink)="importLink($event)"
        (pasteText)="startPasting()"
        (changeLink)="problem.set(null); state.set({ kind: 'empty' })"
        (retry)="retry()"
        (cancel)="cancel()"
        (openDraft)="openDraft($event)"
      />
    }
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportPage {
  private readonly importer = inject(DraftImport);
  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);

  /**
   * Shown as the right-hand pane of the Recipes tab on a wide screen (the household app's
   * rail is beside it): the import screen drops its Drafts link, and the bar's buttons sit
   * under the form.
   */
  readonly embedded = input(false);

  /** Query params from the share page, bound by withComponentInputBinding. */
  readonly url = input<string>();
  readonly title = input<string>();
  readonly text = input<string>();

  protected readonly state = linkedSignal<ImportLinkState>(() => {
    const shared = readShare({ url: this.url(), title: this.title(), text: this.text() });
    return shared.url
      ? { kind: 'shared', url: shared.url, title: shared.title }
      : { kind: 'empty' };
  });

  /** Set while the paste screen shows. A share with text and no link opens straight on it. */
  protected readonly pasting = linkedSignal<PastedRecipe | null>(() => {
    const text = this.text()?.trim();
    const shared = readShare({ url: this.url(), title: this.title(), text: this.text() });
    return text && !shared.url ? { text, source: '' } : null;
  });

  /**
   * Why the pasted text didn't make a draft, or why a link import failed on our side
   * (drafts unavailable, offline). A site that refused the fetch is the blocked state
   * instead, so the owner isn't told a site turned us away when it never got asked.
   */
  protected readonly problem = signal<string | null>(null);

  /** Bumped on every import and on Cancel, so an answer that arrives late is dropped. */
  private attempt = 0;
  private lastUrl: { url: string; title: string | null } | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTicker());
  }

  protected async importLink(url: string): Promise<void> {
    const current = this.state();
    const title = current.kind === 'shared' && current.url === url ? current.title : null;
    this.lastUrl = { url, title };
    const attempt = ++this.attempt;
    this.problem.set(null);
    this.state.set({ kind: 'importing', url, title, stage: 0 });
    this.startTicker();
    let result: ImportResult;
    try {
      result = await this.importer.fromLink(url);
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.stopTicker();
      const failed = await this.stateForError(error);
      if (failed && attempt === this.attempt) {
        this.problem.set(failed);
        this.state.set({ kind: 'shared', url, title });
      }
      return;
    }
    // Cancel was tapped while the server worked: drop the answer, and don't navigate.
    if (attempt !== this.attempt) return;
    const next = await this.stateFor(result, url);
    if (attempt !== this.attempt) return;
    this.stopTicker();
    if (next) this.state.set(next);
  }

  protected async importText({ text, source }: PastedRecipe): Promise<void> {
    const attempt = ++this.attempt;
    this.problem.set(null);
    try {
      const result = await this.importer.fromText(text, isHttpUrl(source) ? source : undefined);
      if (attempt !== this.attempt) return;
      if (result.result === 'unreadable_text') {
        this.problem.set(
          'No ingredients or steps were found. Put each ingredient and each step on its own line.',
        );
        return;
      }
      const next = await this.stateFor(result, source);
      if (attempt !== this.attempt) return;
      if (next) {
        this.pasting.set(null);
        this.state.set(next);
      }
    } catch (error) {
      if (attempt !== this.attempt) return;
      if (error instanceof ImportError && error.code === 'signed_out') return this.signIn();
      this.problem.set(
        error instanceof ImportError ? error.message : 'The import failed. Try again.',
      );
    }
  }

  protected startPasting(): void {
    const s = this.state();
    this.problem.set(null);
    this.pasting.set({ text: '', source: 'url' in s ? s.url : '' });
  }

  /** Back from the paste screen. An import still running there is dropped when it answers. */
  protected leavePasting(): void {
    this.attempt++;
    this.problem.set(null);
    this.pasting.set(null);
  }

  protected retry(): void {
    if (this.lastUrl) void this.importLink(this.lastUrl.url);
  }

  protected cancel(): void {
    this.attempt++;
    this.problem.set(null);
    this.stopTicker();
    const last = this.lastUrl;
    this.state.set(last ? { kind: 'shared', url: last.url, title: last.title } : { kind: 'empty' });
  }

  protected openDraft(id: string): void {
    void this.router.navigate(['/admin/drafts', id]);
  }

  /**
   * The screen for an answer, or null when the page navigates away instead: a new draft
   * opens for review, and a link back to this site opens that recipe if it can't be named.
   */
  private async stateFor(result: ImportResult, url: string): Promise<ImportLinkState | null> {
    switch (result.result) {
      case 'created':
        await this.router.navigate(['/admin/drafts', result.draftId], { replaceUrl: true });
        return null;
      // importText answers unreadable_text itself; a link never gets it.
      case 'no_recipe':
      case 'unreadable_text':
        return { kind: 'no-recipe', url };
      case 'blocked':
        return { kind: 'blocked', url, detail: result.message };
      case 'own_recipe': {
        const slug = result.path.match(/^\/recipes\/([a-z0-9-]+)/)?.[1];
        const recipe = slug ? await this.store.recipeBySlug(slug).catch(() => null) : null;
        if (recipe) return { kind: 'own-recipe', recipe };
        await this.router.navigateByUrl(result.path);
        return null;
      }
      case 'already_imported': {
        if (result.draftId) {
          const draft = await this.store.get(result.draftId).catch(() => null);
          if (draft) return { kind: 'draft-exists', draft: summaryOf(draft) };
        }
        if (result.slug) {
          const recipe = await this.store.recipeBySlug(result.slug).catch(() => null);
          if (recipe) return { kind: 'published-exists', recipe };
        }
        return {
          kind: 'blocked',
          url,
          detail: 'This link was imported before, but its draft is gone.',
        };
      }
    }
  }

  /** The message for a refused import, or null when the owner is sent to sign in instead. */
  private async stateForError(error: unknown): Promise<string | null> {
    if (error instanceof ImportError && error.code === 'signed_out') {
      await this.signIn();
      return null;
    }
    return error instanceof ImportError ? error.message : 'The import failed. Try again.';
  }

  private async signIn(): Promise<void> {
    await this.router.navigate([SIGN_IN_PATH], { queryParams: { next: this.router.url } });
  }

  /** The server doesn't report its stages, so they advance on a timer and wait on the last. */
  private startTicker(): void {
    this.stopTicker();
    this.ticker = setInterval(() => {
      const s = this.state();
      if (s.kind !== 'importing' || s.stage >= IMPORT_STAGES.length - 1) return;
      this.state.set({ ...s, stage: s.stage + 1 });
    }, STAGE_MS);
  }

  private stopTicker(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }
}
