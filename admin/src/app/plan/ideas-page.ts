import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { tagLabel } from '@shared/recipes/display';
import { DraftStore } from '../drafts/draft-store';
import { KitchenStore, MealRef } from '../kitchen/kitchen-store';
import { lastHad } from '../kitchen/plan';
import { capitalize, lastHadLine, lastHadWords } from '../kitchen/relative-time';
import { PLACEHOLDER_PLURAL, PLACEHOLDER_WORD } from '../kitchen/placeholder-name';
import { SyncNote } from '../kitchen/sync-note';

/** The drag data type for a meal dragged from Ideas onto the queue. */
export const MEAL_DRAG_TYPE = 'application/x-family-meal';

type Filter = 'all' | 'stale' | 'goTos' | `tag:${string}`;

interface IdeaRow {
  key: string;
  ref: MealRef;
  name: string;
  line: string;
  last: string | null;
  onShelf: boolean;
}

/**
 * `/admin/plan/ideas` (design screen 3): the shelf of meals to choose from, kept apart from the
 * queue. Recipes the household wants to cook soon, and the go-tos, which are always there.
 * Search reaches every household recipe, on the shelf or not. Add puts a meal at the end of
 * the plan. A go-to can also be made into a recipe: that opens a draft from it, and
 * publishing the draft puts the recipe in the go-to's place.
 */
@Component({
  selector: 'app-ideas-page',
  imports: [NgTemplateOutlet, RouterLink, SyncNote],
  templateUrl: './ideas-page.html',
  styleUrl: './ideas-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdeasPage {
  private readonly store = inject(KitchenStore);
  private readonly drafts = inject(DraftStore);
  private readonly router = inject(Router);

  /** The time "last had" is counted from; fixed in stories. */
  // The router binds a routed page's unmatched inputs to undefined, so `now` alone cannot be trusted.
  readonly now = input<Date | undefined>(undefined);
  protected readonly clock = computed(() => this.now() ?? new Date());
  /** Inside the laptop workspace: no back link or page title. */
  readonly embedded = input(false);

  protected readonly tagLabel = tagLabel;
  protected readonly placeholderPlural = PLACEHOLDER_PLURAL;
  protected readonly placeholderWord = PLACEHOLDER_WORD;
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  /** Keys added to the plan from here, for an "Added" mark. */
  protected readonly added = signal<string[]>([]);
  protected readonly creating = signal(false);
  /** The go-to row whose draft is being opened. */
  protected readonly promoting = signal<string | null>(null);
  protected readonly promoteProblem = signal<string | null>(null);
  protected readonly ready = this.store.ready;

  private readonly last = computed(() => lastHad(this.store.kitchen().meals));

  protected readonly tags = computed(() => {
    const k = this.store.kitchen();
    const shelf = new Set(k.ideas);
    return [...new Set(k.recipes.filter((r) => shelf.has(r.id)).flatMap((r) => r.tags))].sort();
  });

  protected readonly recipes = computed<IdeaRow[]>(() => {
    const k = this.store.kitchen();
    const shelf = new Set(k.ideas);
    const q = this.query().trim().toLowerCase();
    const filter = this.filter();
    if (filter === 'goTos') return [];
    const rows = k.recipes
      .filter((r) => (q ? r.name.toLowerCase().includes(q) : shelf.has(r.id)))
      .filter((r) => !filter.startsWith('tag:') || r.tags.includes(filter.slice(4)))
      .map((r) => {
        const last = this.last().get(`r:${r.id}`) ?? null;
        return {
          key: `r:${r.id}`,
          ref: { recipeId: r.id },
          name: r.name,
          line: lastHadLine(last, this.clock()),
          last,
          onShelf: shelf.has(r.id),
        };
      });
    if (!q && filter === 'all')
      rows.sort((a, b) => k.ideas.indexOf(a.ref.recipeId) - k.ideas.indexOf(b.ref.recipeId));
    return filter === 'stale' ? rows.sort(byStaleness) : rows;
  });

  protected readonly goTos = computed<IdeaRow[]>(() => {
    const q = this.query().trim().toLowerCase();
    const filter = this.filter();
    if (filter.startsWith('tag:')) return [];
    const rows = this.store
      .kitchen()
      .goTos.filter((g) => !q || g.name.toLowerCase().includes(q))
      .map((g) => {
        const last = this.last().get(`g:${g.id}`) ?? null;
        const when = last ? lastHadWords(last, this.clock()) : 'not had yet';
        return {
          key: `g:${g.id}`,
          ref: { goToId: g.id },
          name: g.name,
          line: g.note ? `${capitalize(when)} · ${g.note}` : capitalize(when),
          last,
          onShelf: true,
        };
      });
    return filter === 'stale' ? rows.sort(byStaleness) : rows;
  });

  constructor() {
    void this.store.load();
  }

  protected setFilter(filter: Filter): void {
    this.filter.set(this.filter() === filter ? 'all' : filter);
  }

  protected tagFilter(tag: string): Filter {
    return `tag:${tag}`;
  }

  protected add(row: IdeaRow): void {
    this.store.addMeal(row.ref);
    this.added.update((keys) => [...keys, row.key]);
  }

  /** In the laptop workspace, a row can be dragged onto the queue (see PlanPage). */
  protected dragStart(event: DragEvent, row: IdeaRow): void {
    if (!this.embedded() || !event.dataTransfer) return;
    event.dataTransfer.setData(MEAL_DRAG_TYPE, JSON.stringify(row.ref));
    event.dataTransfer.setData('text/plain', row.name);
    event.dataTransfer.effectAllowed = 'copy';
  }

  protected toggleShelf(row: IdeaRow): void {
    if (!('recipeId' in row.ref)) return;
    if (row.onShelf) this.store.removeIdea(row.ref.recipeId);
    else this.store.addIdea(row.ref.recipeId);
  }

  /**
   * Opens a recipe draft made from the go-to (or the one already open for it). The go-to has
   * to be in the database first, so any change still waiting to sync is sent before asking.
   */
  protected async promote(row: IdeaRow): Promise<void> {
    if (!('goToId' in row.ref) || this.promoting()) return;
    this.promoting.set(row.key);
    this.promoteProblem.set(null);
    try {
      await this.store.load();
      if (this.store.pending()) throw new HttpErrorResponse({ status: 0 });
      const draftId = await this.drafts.promoteGoTo(row.ref.goToId);
      await this.router.navigate(['/admin/drafts', draftId]);
    } catch (error) {
      this.promoteProblem.set(promoteProblem(error, row.name));
      // Gone from the database (made into a recipe elsewhere): show the kitchen as it is now.
      if (hintOf(error) === 'go_to_not_found') void this.store.load();
    } finally {
      this.promoting.set(null);
    }
  }

  protected createGoTo(name: string, note: string, items: string): void {
    if (!name.trim()) return;
    this.store.createGoTo(
      name,
      note,
      items
        .split(',')
        .map((i) => i.trim())
        .filter(Boolean),
    );
    this.creating.set(false);
  }
}

function hintOf(error: unknown): string | undefined {
  return error instanceof HttpErrorResponse ? error.error?.hint : undefined;
}

/** Why "Make it a recipe" didn't open a draft, in words that say whether to try again. */
export function promoteProblem(error: unknown, name: string): string {
  const hint = hintOf(error);
  if (hint === 'go_to_not_found')
    return `${name} isn’t a ${PLACEHOLDER_WORD} anymore. It may already be a recipe.`;
  if (hint === 'not_admin') return `Only an admin can make a ${PLACEHOLDER_WORD} into a recipe.`;
  if (error instanceof HttpErrorResponse && error.status === 0)
    return `You’re offline. Make ${name} a recipe when you’re connected.`;
  return `Couldn’t start a recipe from ${name}. Try again in a minute.`;
}

/** Longest since last had first; never had first of all. */
function byStaleness(a: IdeaRow, b: IdeaRow): number {
  return (a.last ?? '').localeCompare(b.last ?? '');
}
