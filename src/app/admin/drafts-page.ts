import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { DraftRow, DraftStore } from '../drafts/draft-store';
import { DraftSummary } from '../drafts/draft.model';
import { DraftsList } from '../import/drafts-list/drafts-list';

/** How long Undo stays after a delete (#61: no confirm, an undo instead). */
export const UNDO_MS = 8000;

/**
 * `/admin`: the owner's drafts (#68). Opens a draft for review, deletes one from its ⋯ menu
 * with an undo, and starts an import. The list itself is the import folder's screen.
 *
 * The design has no place for signing out, so the page adds a small chip beside the theme
 * toggle, in the header's clear corner, outside the import screen itself.
 */
@Component({
  selector: 'app-drafts-page',
  imports: [DraftsList],
  template: `
    <button type="button" class="chip signout" [disabled]="signingOut()" (click)="signOut()">
      Sign out
    </button>
    @if (failed()) {
      <p class="notice" role="alert">The drafts couldn't load. Check your connection and reload.</p>
    } @else if (actionProblem(); as message) {
      <p class="notice" role="alert">{{ message }}</p>
    }
    @if (drafts(); as list) {
      <app-drafts-list
        [drafts]="list"
        [deleted]="deleted()"
        [now]="now"
        (openDraft)="open($event)"
        (draftMenu)="menuFor.set($event)"
        (undoDelete)="undo()"
        (importRecipe)="startImport()"
      />
    } @else if (!failed()) {
      <p class="loading" role="status">Loading drafts…</p>
    }
    <dialog #menu class="menu" aria-labelledby="menu-title" (close)="menuFor.set(null)">
      @if (menuDraft(); as draft) {
        <h2 id="menu-title" class="h">{{ draft.name }}</h2>
        <button type="button" class="btn btn-ghost" (click)="remove(draft)">Delete draft</button>
        <button type="button" class="btn btn-ghost" (click)="menuFor.set(null)">Cancel</button>
      }
    </dialog>
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftsPage {
  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly menu = viewChild.required<ElementRef<HTMLDialogElement>>('menu');

  protected readonly now = new Date();
  protected readonly drafts = signal<DraftSummary[] | null>(null);
  /** The list couldn't load. */
  protected readonly failed = signal(false);
  /** A delete or an undo failed. Kept apart from `failed`, which every reload resets. */
  protected readonly actionProblem = signal<string | null>(null);
  /** The draft whose ⋯ menu is open. */
  protected readonly menuFor = signal<string | null>(null);
  protected readonly menuDraft = computed(
    () => this.drafts()?.find((d) => d.id === this.menuFor()) ?? null,
  );
  /** The draft just deleted, while its undo lasts. */
  protected readonly deleted = signal<{ name: string; row: DraftRow } | null>(null);
  private undoTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly signingOut = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearUndo());
    // The ⋯ menu is a modal sheet, open while `menuFor` names a draft.
    effect(() => {
      const dialog = this.menu().nativeElement;
      const want = this.menuFor() !== null;
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
    void this.load();
  }

  protected open(id: string): void {
    void this.router.navigate(['/admin/drafts', id]);
  }

  protected startImport(): void {
    void this.router.navigateByUrl('/admin/import');
  }

  /** Signs out (locally even when offline) and leaves for the public recipe list. */
  protected async signOut(): Promise<void> {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } finally {
      this.signingOut.set(false);
    }
  }

  protected async remove(draft: DraftSummary): Promise<void> {
    this.menuFor.set(null);
    this.drafts.update((list) => list?.filter((d) => d.id !== draft.id) ?? null);
    try {
      const row = await this.store.delete(draft.id);
      if (!row) return;
      this.clearUndo();
      this.deleted.set({ name: draft.name, row });
      this.undoTimer = setTimeout(() => this.deleted.set(null), UNDO_MS);
    } catch {
      this.actionProblem.set("The draft couldn't be deleted. Check your connection and try again.");
      await this.load();
    }
  }

  protected async undo(): Promise<void> {
    const gone = this.deleted();
    if (!gone) return;
    this.clearUndo();
    this.deleted.set(null);
    try {
      await this.store.restore(gone.row);
    } catch {
      this.actionProblem.set(
        "The draft couldn't be put back. Check your connection and try again.",
      );
    }
    await this.load();
  }

  private async load(): Promise<void> {
    try {
      this.drafts.set(await this.store.list());
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }

  private clearUndo(): void {
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = null;
  }
}
