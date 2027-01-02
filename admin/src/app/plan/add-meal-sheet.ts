import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { KitchenStore, MealRef } from '../kitchen/kitchen-store';
import { wouldAdd } from '../kitchen/groceries';
import { lastHad, mealKey, queued } from '../kitchen/plan';
import {
  PLACEHOLDER_NAME,
  PLACEHOLDER_PLURAL,
  PLACEHOLDER_WORD,
} from '../kitchen/placeholder-name';
import { lastHadWords } from '../kitchen/relative-time';

/** A row in the sheet: a recipe or a quick meal (a go-to) that can go on the plan. */
interface Option {
  key: string;
  ref: MealRef;
  name: string;
  line: string;
  ingredientIds: string[];
}

/**
 * "Add a meal": one sheet with a search field on top, then From Ideas, the quick meals and
 * every other recipe A to Z, and below the matches `Add "<typed>" as a quick meal`. What is
 * already queued says "On the plan" and offers "Add again". Picking a meal asks nothing more;
 * leftovers and lunch are set later on the card. It stays open to add a few in a row, and
 * says what each would add to the grocery list.
 */
@Component({
  selector: 'app-add-meal-sheet',
  imports: [NgTemplateOutlet],
  templateUrl: './add-meal-sheet.html',
  styleUrl: './add-meal-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddMealSheet {
  private readonly store = inject(KitchenStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');

  readonly open = model(false);
  readonly now = input<Date>(new Date());

  protected readonly query = signal('');
  protected readonly placeholderPlural = PLACEHOLDER_PLURAL;
  protected readonly placeholderWord = PLACEHOLDER_WORD;
  protected readonly where = signal<'end' | 'top'>('end');
  /** What was added while the sheet was open, newest last, and what it put on the list. */
  protected readonly added = signal<{ key: string; name: string; adds: string[] }[]>([]);

  private readonly last = computed(() => lastHad(this.store.kitchen().meals));

  private readonly recipes = computed<Option[]>(() =>
    this.store.kitchen().recipes.map((r) => {
      const last = this.last().get(`r:${r.id}`) ?? null;
      return {
        key: `r:${r.id}`,
        ref: { recipeId: r.id },
        name: r.name,
        line: last ? lastHadWords(last, this.now()) : 'new',
        ingredientIds: r.ingredientIds,
      };
    }),
  );

  private readonly goTos = computed<Option[]>(() =>
    this.store.kitchen().goTos.map((g) => {
      const last = this.last().get(`g:${g.id}`) ?? null;
      return {
        key: `g:${g.id}`,
        ref: { goToId: g.id },
        name: g.name,
        line: `${PLACEHOLDER_NAME} · ${lastHadWords(last, this.now())}`,
        ingredientIds: g.ingredientIds,
      };
    }),
  );

  private readonly matches = (o: Option) =>
    o.name.toLowerCase().includes(this.query().trim().toLowerCase());

  protected readonly ideas = computed(() => {
    const ideas = new Set(this.store.kitchen().ideas);
    return this.recipes().filter(
      (o) => ideas.has((o.ref as { recipeId: string }).recipeId) && this.matches(o),
    );
  });

  protected readonly goToOptions = computed(() =>
    this.goTos()
      .filter(this.matches)
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  /** Every recipe that matches and isn't on the Ideas shelf, A to Z. */
  protected readonly others = computed(() => {
    const ideas = new Set(this.store.kitchen().ideas);
    return this.recipes()
      .filter((o) => !ideas.has((o.ref as { recipeId: string }).recipeId) && this.matches(o))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  /** What is queued now, so a reopened sheet doesn't offer it as new. */
  private readonly onThePlan = computed(
    () => new Set(queued(this.store.kitchen().meals).map((m) => mealKey(m))),
  );

  /** The typed name for `Add "…" as a quick meal`, unless a recipe or quick meal has exactly it. */
  protected readonly createName = computed(() => {
    const q = this.query().trim();
    if (!q) return null;
    const lower = q.toLowerCase();
    const taken = [...this.recipes(), ...this.goTos()].some((o) => o.name.toLowerCase() === lower);
    return taken ? null : q;
  });

  protected readonly nothingFound = computed(
    () =>
      !!this.query().trim() &&
      !this.ideas().length &&
      !this.goToOptions().length &&
      !this.others().length,
  );

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      const want = this.open();
      if (want && !dialog.open) {
        this.added.set([]);
        this.query.set('');
        dialog.showModal();
      }
      if (!want && dialog.open) dialog.close();
    });
  }

  protected isOnThePlan(key: string): boolean {
    return this.onThePlan().has(key as never);
  }

  protected add(option: Option): void {
    this.store.addMeal(option.ref, this.where());
    const adds = wouldAdd(this.store.kitchen(), option.ingredientIds);
    this.added.update((list) => [...list, { key: option.key, name: option.name, adds }]);
  }

  protected createGoTo(name: string): void {
    const id = this.store.createGoTo(name);
    this.store.addMeal({ goToId: id }, this.where());
    this.added.update((list) => [...list, { key: `g:${id}`, name, adds: [] }]);
    this.query.set('');
    this.search()?.nativeElement.focus();
  }

  protected addsLine(adds: string[]): string {
    if (!adds.length) return 'Nothing new for the grocery list.';
    if (adds.length <= 3) return `Adds ${joinAnd(adds)} to the grocery list.`;
    return `Adds ${adds.slice(0, 2).join(', ')} and ${adds.length - 2} more to the grocery list.`;
  }
}

function joinAnd(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
