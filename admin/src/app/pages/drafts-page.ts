import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { DraftRow, DraftStore } from '../drafts/draft-store';
import { DraftSummary } from '@shared/drafts/draft.model';
import { DraftsList } from '../import/drafts-list/drafts-list';
import { httpResource } from '@angular/common/http';
import { RecipeStore, RecipeSummaryRow } from '@shared/recipes/recipe-store';
import { ImportPage } from './import-page';

/** How long Undo stays after a delete (#61: no confirm, an undo instead). */
export const UNDO_MS = 8000;

/**
 * Matches from the width where the Recipes tab splits into a list and an import pane. A token,
 * so specs (jsdom has no matchMedia) can hand in their own.
 */
export const WIDE_SCREEN = new InjectionToken<MediaQueryList | null>('WIDE_SCREEN', {
  factory: () => (typeof matchMedia === 'function' ? matchMedia('(min-width: 960px)') : null),
});

/**
 * The Recipes tab: the owner's drafts (#68), then every published recipe. Opens a draft for
 * review, deletes one from its ⋯ menu with an undo, and starts an import. The drafts list
 * itself is the import folder's screen.
 *
 * The design has no place for signing out or the household, so the page adds an Account chip
 * beside the theme toggle, in the header's clear corner, outside the import screen itself. It
 * opens a sheet with Household and Sign out.
 */
@Component({
  selector: 'app-drafts-page',
  imports: [DraftsList, ImportPage, RouterLink],
  template: `
    @if (!embedded()) {
      <button
        type="button"
        class="chip signout"
        aria-haspopup="dialog"
        [disabled]="signingOut()"
        (click)="accountOpen.set(true)"
      >
        Account
      </button>
    }
    @if (failed()) {
      <p class="notice" role="alert">The drafts couldn't load. Check your connection and reload.</p>
    } @else if (actionProblem(); as message) {
      <p class="notice" role="alert">{{ message }}</p>
    }
    <div class="recipes-split" [class.wide]="split()">
      <div class="recipes-pane">
        @if (embedded()) {
          <div class="recipe-tabs" role="group" aria-label="Recipes">
            <button
              type="button"
              class="chip"
              [attr.aria-pressed]="tab() === 'published'"
              (click)="tab.set('published')"
            >
              Published{{ published().length ? ' · ' + published().length : '' }}
            </button>
            <button
              type="button"
              class="chip"
              [attr.aria-pressed]="tab() === 'drafts'"
              (click)="tab.set('drafts')"
            >
              Drafts{{ drafts()?.length ? ' · ' + drafts()!.length : '' }}
            </button>
          </div>
        }
        @if (!embedded() || tab() === 'drafts') {
          @if (drafts(); as list) {
            <app-drafts-list
              [class.fit]="embedded()"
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
        } @else {
          <section class="published" aria-labelledby="published-title">
            <h1 id="published-title" class="sr-only">Published</h1>
            @if (publishedList.error()) {
              <p class="k-muted">The recipes couldn't load. Check your connection and reload.</p>
            } @else if (publishedList.isLoading() && !published().length) {
              <p class="k-muted" role="status">Loading recipes…</p>
            } @else {
              <ul class="published-list">
                @for (recipe of published(); track recipe.slug) {
                  <li class="published-row">
                    <a class="published-name" [href]="'/recipes/' + recipe.slug">{{
                      recipe.name
                    }}</a>
                    <a
                      class="chip"
                      [routerLink]="['/admin/recipes', recipe.slug, 'edit']"
                      [attr.aria-label]="'Edit ' + recipe.name"
                      >Edit</a
                    >
                  </li>
                } @empty {
                  <li class="k-muted published-none">No published recipes yet.</li>
                }
              </ul>
            }
          </section>
        }
      </div>
      @if (split()) {
        <section class="import-pane" aria-label="Import a recipe">
          <app-import-page [embedded]="true" />
        </section>
      }
    </div>
    <dialog #menu class="menu" aria-labelledby="menu-title" (close)="menuFor.set(null)">
      @if (menuDraft(); as draft) {
        <h2 id="menu-title" class="h">{{ draft.name }}</h2>
        <button type="button" class="btn btn-ghost" (click)="remove(draft)">Delete draft</button>
        <button type="button" class="btn btn-ghost" (click)="menuFor.set(null)">Cancel</button>
      }
    </dialog>
    <dialog #account class="menu" aria-labelledby="account-title" (close)="accountOpen.set(false)">
      @if (accountOpen()) {
        <h2 id="account-title" class="h">Account</h2>
        <button type="button" class="btn btn-ghost" (click)="openHousehold()">Household</button>
        <button type="button" class="btn btn-ghost" (click)="signOut()">Sign out</button>
        <button type="button" class="btn btn-ghost" (click)="accountOpen.set(false)">Cancel</button>
      }
    </dialog>
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftsPage {
  /**
   * Inside the household app's tabs (the Recipes tab), which have their own Account button,
   * so the page leaves its chip out. Set from the route's data.
   */
  readonly embedded = input(false);

  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly recipes = inject(RecipeStore);
  private readonly menu = viewChild.required<ElementRef<HTMLDialogElement>>('menu');
  private readonly account = viewChild.required<ElementRef<HTMLDialogElement>>('account');

  protected readonly now = new Date();
  /**
   * Every published recipe, listed below the drafts in the Recipes tab: each opens on the
   * site, or in the editor. Read the way the site's Home reads them, so the list doesn't
   * wait on the planner's tables.
   */
  protected readonly publishedList = httpResource<RecipeSummaryRow[]>(() =>
    this.embedded() ? this.recipes.listRequest() : undefined,
  );
  /** Which list the Recipes tab shows. Published first: that's the recipe collection. */
  protected readonly tab = signal<'published' | 'drafts'>('published');
  protected readonly published = computed(() =>
    this.publishedList.hasValue() ? this.recipes.toSummaries(this.publishedList.value()) : [],
  );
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
  /** The Account sheet is open. */
  protected readonly accountOpen = signal(false);

  /**
   * A wide screen (960px up) in the Recipes tab: the lists keep the left pane and import
   * takes the right, so the drafts stay in view. A phone opens import as its own screen.
   */
  private readonly wideQuery = inject(WIDE_SCREEN);
  private readonly wide = signal(this.wideQuery?.matches ?? false);
  protected readonly split = computed(() => this.embedded() && this.wide());

  constructor() {
    const onWide = (event: MediaQueryListEvent) => this.wide.set(event.matches);
    this.wideQuery?.addEventListener('change', onWide);
    inject(DestroyRef).onDestroy(() => this.wideQuery?.removeEventListener('change', onWide));
    inject(DestroyRef).onDestroy(() => this.clearUndo());
    // The ⋯ menu is a modal sheet, open while `menuFor` names a draft.
    effect(() => {
      const dialog = this.menu().nativeElement;
      const want = this.menuFor() !== null;
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
    effect(() => {
      const dialog = this.account().nativeElement;
      const want = this.accountOpen();
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
    void this.load();
  }

  protected openHousehold(): void {
    this.accountOpen.set(false);
    void this.router.navigateByUrl('/admin/household');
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
    this.accountOpen.set(false);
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
