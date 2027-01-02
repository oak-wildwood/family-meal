import {
  ChangeDetectionStrategy,
  Injector,
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenStore } from '../kitchen/kitchen-store';
import { PlanMeal } from '../kitchen/kitchen.model';
import { groceryList } from '../kitchen/groceries';
import {
  MealIndex,
  cookedThisPlan,
  inTheFridge,
  lastHad,
  mealKey,
  moved,
  pantryNeeds,
  dropIndex,
  placed,
  queued,
} from '../kitchen/plan';
import { PLACEHOLDER_NAME } from '../kitchen/placeholder-name';
import { lastHadWords } from '../kitchen/relative-time';

/** How long Undo stays after marking a meal cooked. */
export const COOKED_UNDO_MS = 8000;

/** A queued meal as its card shows it. */
interface Card {
  meal: PlanMeal;
  name: string;
  isGoTo: boolean;
  slug: string | null;
  /** "Last had 5 weeks ago", "Go-to · last week", "New · Lunch too". */
  line: string;
  /** Names of what it needs that the pantry has Low or Out, with whether the list has them. */
  needs: { name: string; onList: boolean }[];
}

/**
 * The meal queue (design screen 1): "In the fridge", the dinners still to cook in order, and the
 * ones cooked this plan, crossed off. A recipe's name opens its page, and each queued card has
 * an options button for its menu; a go-to has no page, so its name opens the menu too. Reorder
 * by the drag handle, or with Move up / Move down in the card's menu for one hand. A member gets
 * the same list without the planning controls.
 */
@Component({
  selector: 'app-meal-queue',
  templateUrl: './meal-queue.html',
  styleUrl: './meal-queue.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.roomy]': 'roomy()' },
})
export class MealQueue {
  private readonly store = inject(KitchenStore);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);
  private readonly menuDialog = viewChild.required<ElementRef<HTMLDialogElement>>('menu');
  private readonly list = viewChild<ElementRef<HTMLOListElement>>('list');

  /** A wider layout (the laptop workspace). */
  readonly roomy = input(false);
  /** The time "last had" is counted from; fixed in stories. */
  readonly now = input<Date>(new Date());

  protected readonly canPlan = computed(() => this.auth.role() === 'admin');
  private readonly index = computed(() => new MealIndex(this.store.kitchen()));
  private readonly meals = computed(() => this.store.kitchen().meals);
  private readonly last = computed(() => lastHad(this.meals()));
  protected readonly queue = computed(() => queued(this.meals()));
  protected readonly cooked = computed(() => cookedThisPlan(this.meals()));
  protected readonly fridge = computed(() =>
    inTheFridge(this.meals()).map((m) => ({
      meal: m,
      name: this.index().name(m),
      slug: this.index().recipe(m)?.slug ?? null,
      servings: m.leftoverServings,
    })),
  );

  protected readonly cards = computed<Card[]>(() => {
    const k = this.store.kitchen();
    const index = this.index();
    const pantry = new Map(k.pantry.map((p) => [p.ingredientId, p.state]));
    const names = new Map(k.ingredients.map((i) => [i.id, i.name]));
    const list = groceryList(k);
    const onList = new Set(
      [...list.sections.flatMap((s) => s.lines), ...list.ticked]
        .filter((l) => l.rowId)
        .map((l) => l.ingredientId),
    );
    return this.queue().map((meal) => {
      const goTo = index.goTo(meal);
      const last = this.last().get(mealKey(meal)) ?? null;
      const when = lastHadWords(last, this.now());
      const parts = goTo ? [PLACEHOLDER_NAME, when] : [last ? `Last had ${when}` : 'New'];
      if (meal.lunch) parts.push(goTo ? 'lunch too' : 'Lunch too');
      return {
        meal,
        name: index.name(meal),
        isGoTo: !!goTo,
        slug: index.recipe(meal)?.slug ?? null,
        line: parts.join(' · '),
        needs: pantryNeeds(index.ingredientIds(meal), pantry).map((id) => ({
          name: names.get(id) ?? '',
          onList: onList.has(id),
        })),
      };
    });
  });

  protected readonly cookedRows = computed(() =>
    this.cooked().map((m) => ({
      meal: m,
      name: this.index().name(m),
      slug: this.index().recipe(m)?.slug ?? null,
    })),
  );

  /** The card whose menu is open. */
  protected readonly menuFor = signal<string | null>(null);
  protected readonly menuCard = computed(
    () => this.cards().find((c) => c.meal.id === this.menuFor()) ?? null,
  );
  /** The meal just marked cooked, while its Undo lasts. */
  protected readonly justCooked = signal<{ id: string; name: string } | null>(null);
  private undoTimer: ReturnType<typeof setTimeout> | null = null;

  /** The card being dragged and the gap it would drop into (0 to the queue's length). */
  protected readonly dragging = signal<{ id: string; from: number; to: number } | null>(null);

  constructor() {
    effect(() => {
      const dialog = this.menuDialog().nativeElement;
      const want = this.menuCard() !== null;
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
    inject(DestroyRef).onDestroy(() => this.clearUndo());
  }

  protected servingsLabel(servings: number | null): string {
    return servings ? `about ${servings} ${servings === 1 ? 'serving' : 'servings'}` : 'some left';
  }

  protected markCooked(card: Card): void {
    this.store.setCooked(card.meal.id, true);
    this.clearUndo();
    this.justCooked.set({ id: card.meal.id, name: card.name });
    this.undoTimer = setTimeout(() => this.justCooked.set(null), COOKED_UNDO_MS);
  }

  protected undoCooked(): void {
    const meal = this.justCooked();
    if (meal) this.store.setCooked(meal.id, false);
    this.clearUndo();
  }

  /** A crossed-off meal back to the queue. */
  protected uncook(id: string): void {
    this.store.setCooked(id, false);
  }

  protected eaten(id: string): void {
    this.store.leftoversEaten(id);
  }

  protected addNeed(name: string): void {
    this.store.addGrocery(name);
  }

  protected move(id: string, by: number): void {
    const next = moved(this.queue(), id, by);
    if (next) this.store.setOrder(next.map((m) => m.id));
    this.menuFor.set(null);
  }

  protected setLunch(id: string, lunch: boolean): void {
    this.store.setLunch(id, lunch);
  }

  protected setLeftovers(meal: PlanMeal, has: boolean): void {
    this.store.setLeftovers(meal.id, has, meal.leftoverServings);
  }

  protected setServings(meal: PlanMeal, by: number): void {
    const next = Math.min(20, Math.max(1, (meal.leftoverServings ?? 2) + by));
    this.store.setLeftovers(meal.id, true, next);
  }

  protected backToIdeas(id: string): void {
    this.menuFor.set(null);
    this.store.backToIdeas(id);
  }

  protected remove(id: string): void {
    this.menuFor.set(null);
    this.store.removeMeal(id);
  }

  // ---- Drag to reorder (by the handle; keyboard arrows on the handle too) ----------------

  protected handleKey(event: KeyboardEvent, id: string): void {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    const next = moved(this.queue(), id, by);
    if (!next) return;
    this.store.setOrder(next.map((m) => m.id));
    // Keep focus on the handle the meal moved with.
    // After the re-render, which moves the card's node.
    afterNextRender(
      () =>
        this.list()
          ?.nativeElement.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected dragStart(event: PointerEvent, id: string): void {
    if (event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const from = this.queue().findIndex((m) => m.id === id);
    this.dragging.set({ id, from, to: from });
  }

  protected dragMove(event: PointerEvent): void {
    const drag = this.dragging();
    const list = this.list()?.nativeElement;
    if (!drag || !list) return;
    const cards = [...list.querySelectorAll<HTMLElement>(':scope > li')];
    let to = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const box = cards[i].getBoundingClientRect();
      if (event.clientY < box.top + box.height / 2) {
        to = i;
        break;
      }
    }
    if (to !== drag.to) this.dragging.set({ ...drag, to });
  }

  /** Whether to draw the drop line before card `i` (or, with `after`, after the last card). */
  protected dropLine(i: number, after = false): boolean {
    const drag = this.dragging();
    if (!drag) return false;
    const slot = after ? i + 1 : i;
    return drag.to === slot && dropIndex(drag.from, slot) !== null;
  }

  protected dragEnd(): void {
    const drag = this.dragging();
    this.dragging.set(null);
    if (!drag) return;
    const from = this.queue().findIndex((m) => m.id === drag.id);
    const to = dropIndex(from, drag.to);
    if (to === null) return;
    this.store.setOrder(placed(this.queue(), drag.id, to).map((m) => m.id));
  }

  private clearUndo(): void {
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = null;
    this.justCooked.set(null);
  }
}
