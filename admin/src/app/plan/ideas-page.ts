import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { tagLabel } from '@shared/recipes/display';
import { KitchenStore, MealRef } from '../kitchen/kitchen-store';
import { lastHad } from '../kitchen/plan';
import { capitalize, lastHadLine, lastHadWords } from '../kitchen/relative-time';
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
 * the plan.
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

  /** The time "last had" is counted from; fixed in stories. */
  readonly now = input<Date>(new Date());
  /** Inside the laptop workspace: no back link or page title. */
  readonly embedded = input(false);

  protected readonly tagLabel = tagLabel;
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  /** Keys added to the plan from here, for an "Added" mark. */
  protected readonly added = signal<string[]>([]);
  protected readonly creating = signal(false);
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
          line: lastHadLine(last, this.now()),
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
        const when = last ? lastHadWords(last, this.now()) : 'not had yet';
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

/** Longest since last had first; never had first of all. */
function byStaleness(a: IdeaRow, b: IdeaRow): number {
  return (a.last ?? '').localeCompare(b.last ?? '');
}
