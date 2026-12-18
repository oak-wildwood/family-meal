import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '@shared/auth/auth.service';
import { scaleColumns } from '@shared/recipes/scaling/scale-memory';
import { asChoice, type ScaleChoice } from '@shared/recipes/scaling/scale-recipe';
import { KitchenApi, KitchenOp, byId } from './kitchen-api';
import {
  EMPTY_KITCHEN,
  GoTo,
  Kitchen,
  PantryPlace,
  PantryState,
  PlanMeal,
  SyncState,
} from './kitchen.model';
import { GroceryLine } from './groceries';
import { positionFor, queued } from './plan';
import { placeFor } from './sections';

/** What the app keeps on the phone: the last kitchen it saw and the changes not yet saved. */
interface Saved {
  kitchen: Kitchen;
  outbox: KitchenOp[];
}

const STORAGE_PREFIX = 'family-meal.kitchen.v1.';

/** A meal to plan: a recipe or a go-to. */
export type MealRef = { recipeId: string } | { goToId: string };

/**
 * The household's plan, pantry and grocery list, shared by every household screen.
 *
 * It works offline, because the list is used in the store: every change shows at once, is kept
 * on the phone with the last data seen, and is sent in order when there is a connection
 * (`sync()` says how that is going). A change the database refuses is dropped and the data is
 * loaded again, so the screen never keeps showing something that didn't save.
 */
@Injectable({ providedIn: 'root' })
export class KitchenStore {
  private readonly api = inject(KitchenApi);
  private readonly auth = inject(AuthService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly state = signal<Kitchen>(EMPTY_KITCHEN);
  private readonly outbox = signal<KitchenOp[]>([]);
  private readonly sending = signal(false);
  private readonly offline = signal(false);
  private readonly refused = signal(false);
  private loading: Promise<void> | null = null;
  private loadedFor: string | null = null;
  /**
   * Bumped by every local change and every change of user. A load that started before the
   * last bump is stale: it would undo a change made while it ran, or show another user's data.
   */
  private revision = 0;

  readonly kitchen = this.state.asReadonly();
  /** True once there is something to show, from the phone or the database. */
  readonly ready = signal(false);
  /** True when nothing could be loaded at all (offline on a first visit, or an error). */
  readonly loadFailed = signal(false);
  readonly pending = computed(() => this.outbox().length);
  readonly sync = computed<SyncState>(() => {
    if (this.refused()) return 'failed';
    if (this.offline()) return 'offline';
    if (this.sending() || this.outbox().length) return 'saving';
    return 'synced';
  });

  constructor() {
    if (!this.browser) return;
    const retry = () => {
      this.offline.set(false);
      void this.flush();
    };
    window.addEventListener('online', retry);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('online', retry));
  }

  /** Loads the kitchen once per signed-in user; later calls refresh it quietly. */
  load(): Promise<void> {
    const userId = this.auth.session()?.userId ?? null;
    if (userId !== this.loadedFor) {
      this.loadedFor = userId;
      this.revision++;
      this.loading = null;
      this.restore(userId);
    }
    this.loading ??= this.fetch().finally(() => (this.loading = null));
    return this.loading;
  }

  /** Dismisses a "save failed" notice. */
  clearFailure(): void {
    this.refused.set(false);
  }

  // ---- The plan ----------------------------------------------------------------------

  addMeal(ref: MealRef, where: 'end' | 'top' = 'end'): string {
    const k = this.state();
    const recipe = 'recipeId' in ref ? k.recipes.find((r) => r.id === ref.recipeId) : undefined;
    const meal: PlanMeal = {
      id: newId(),
      recipeId: 'recipeId' in ref ? ref.recipeId : null,
      goToId: 'goToId' in ref ? ref.goToId : null,
      position: positionFor(where, queued(k.meals)),
      lunch: false,
      hasLeftovers: (recipe?.leftoverMeals ?? 0) > 0,
      leftoverServings: null,
      cookedAt: null,
      leftoversEatenAt: null,
      archivedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.apply(
      (s) => ({ ...s, meals: [...s.meals, meal] }),
      [
        {
          method: 'POST',
          path: 'plan_meals',
          body: {
            id: meal.id,
            recipe_id: meal.recipeId,
            go_to_id: meal.goToId,
            position: meal.position,
            has_leftovers: meal.hasLeftovers,
          },
        },
      ],
    );
    return meal.id;
  }

  /** Puts the queue in this order (after a drag, or Move up / Move down). */
  setOrder(ids: string[]): void {
    const at = new Map(ids.map((id, i) => [id, i + 1]));
    this.apply(
      (s) => ({
        ...s,
        meals: s.meals.map((m) => (at.has(m.id) ? { ...m, position: at.get(m.id)! } : m)),
      }),
      [{ method: 'POST', path: 'rpc/set_plan_order', body: { ids } }],
    );
  }

  setCooked(id: string, cooked: boolean): void {
    this.patchMeal(id, { cookedAt: cooked ? new Date().toISOString() : null });
  }

  setLunch(id: string, lunch: boolean): void {
    this.patchMeal(id, { lunch });
  }

  setLeftovers(id: string, hasLeftovers: boolean, servings: number | null = null): void {
    this.patchMeal(id, { hasLeftovers, leftoverServings: hasLeftovers ? servings : null });
  }

  leftoversEaten(id: string, eaten = true): void {
    this.patchMeal(id, { leftoversEatenAt: eaten ? new Date().toISOString() : null });
  }

  /** The size a planned meal is made at; 1x clears it. */
  setMealScale(id: string, choice: ScaleChoice): void {
    const columns = scaleColumns(choice);
    const scale = columns ? asChoice(choice) : undefined;
    this.apply(
      (s) => ({
        ...s,
        meals: s.meals.map((m) => {
          if (m.id !== id) return m;
          const { scale: _old, ...meal } = m;
          return scale ? { ...meal, scale } : meal;
        }),
      }),
      [
        {
          method: 'PATCH',
          path: `plan_meals?${byId(id)}`,
          body: { scale_factor: columns?.factor ?? null, scale_quarts: columns?.quarts ?? null },
        },
      ],
    );
  }

  removeMeal(id: string): void {
    this.apply(
      (s) => ({ ...s, meals: s.meals.filter((m) => m.id !== id) }),
      [{ method: 'DELETE', path: `plan_meals?${byId(id)}` }],
    );
  }

  /** Takes a meal off the plan and, for a recipe, back onto the Ideas shelf. */
  backToIdeas(id: string): void {
    const meal = this.state().meals.find((m) => m.id === id);
    this.removeMeal(id);
    if (meal?.recipeId) this.addIdea(meal.recipeId);
  }

  /** Cooked meals roll into History; the ones still to cook stay. Nothing is lost. */
  startNewPlan(): void {
    const now = new Date().toISOString();
    this.apply(
      (s) => ({
        ...s,
        meals: s.meals.map((m) => (!m.archivedAt && m.cookedAt ? { ...m, archivedAt: now } : m)),
      }),
      [
        {
          method: 'PATCH',
          path: 'plan_meals?archived_at=is.null&cooked_at=not.is.null',
          body: { archived_at: now },
        },
      ],
    );
  }

  // ---- Ideas and go-tos -----------------------------------------------------------------

  addIdea(recipeId: string): void {
    if (this.state().ideas.includes(recipeId)) return;
    this.apply(
      (s) => ({ ...s, ideas: [...s.ideas, recipeId] }),
      [{ method: 'POST', path: 'idea_recipes', body: { recipe_id: recipeId } }],
    );
  }

  removeIdea(recipeId: string): void {
    this.apply(
      (s) => ({ ...s, ideas: s.ideas.filter((id) => id !== recipeId) }),
      [{ method: 'DELETE', path: `idea_recipes?recipe_id=eq.${encodeURIComponent(recipeId)}` }],
    );
  }

  /** Adds a go-to (a name, a note, and a few grocery items it needs). Its id. */
  createGoTo(name: string, note: string | null = null, items: string[] = []): string {
    const trimmed = name.trim();
    const existing = this.state().goTos.find((g) => g.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing.id;
    const ingredientIds = [...new Set(items.map((i) => this.ensureIngredient(i)).filter(isId))];
    const goTo: GoTo = { id: newId(), name: trimmed, note: note?.trim() || null, ingredientIds };
    this.apply(
      (s) => ({ ...s, goTos: [...s.goTos, goTo].sort((a, b) => a.name.localeCompare(b.name)) }),
      [
        { method: 'POST', path: 'go_tos', body: { id: goTo.id, name: goTo.name, note: goTo.note } },
        ...ingredientIds.map((ingredientId): KitchenOp => ({
          method: 'POST',
          path: 'go_to_ingredients',
          body: { go_to_id: goTo.id, ingredient_id: ingredientId },
        })),
      ],
    );
    return goTo.id;
  }

  deleteGoTo(id: string): void {
    this.apply(
      (s) => ({
        ...s,
        goTos: s.goTos.filter((g) => g.id !== id),
        meals: s.meals.filter((m) => m.goToId !== id),
      }),
      [{ method: 'DELETE', path: `go_tos?${byId(id)}` }],
    );
  }

  // ---- The pantry ------------------------------------------------------------------------

  setPantryState(itemId: string, state: PantryState): void {
    this.apply(
      (s) => ({ ...s, pantry: s.pantry.map((p) => (p.id === itemId ? { ...p, state } : p)) }),
      [{ method: 'PATCH', path: `pantry_items?${byId(itemId)}`, body: { state } }],
    );
  }

  setPantryPlace(itemId: string, place: PantryPlace): void {
    this.apply(
      (s) => ({ ...s, pantry: s.pantry.map((p) => (p.id === itemId ? { ...p, place } : p)) }),
      [{ method: 'PATCH', path: `pantry_items?${byId(itemId)}`, body: { place } }],
    );
  }

  /**
   * Puts a standard name in the pantry, or sets its state if it is there already. Returns the
   * pantry item's id, or null for a blank name.
   */
  addToPantry(name: string, place?: PantryPlace, state: PantryState = 'have'): string | null {
    const ingredientId = this.ensureIngredient(name);
    if (!ingredientId) return null;
    const existing = this.state().pantry.find((p) => p.ingredientId === ingredientId);
    if (existing) {
      if (existing.state !== state) this.setPantryState(existing.id, state);
      return existing.id;
    }
    const item = { id: newId(), ingredientId, state, place: place ?? placeFor(name) };
    this.apply(
      (s) => ({ ...s, pantry: [...s.pantry, item] }),
      [
        {
          method: 'POST',
          path: 'pantry_items',
          body: { id: item.id, ingredient_id: ingredientId, state, place: item.place },
        },
      ],
    );
    return item.id;
  }

  removeFromPantry(itemId: string): void {
    this.apply(
      (s) => ({ ...s, pantry: s.pantry.filter((p) => p.id !== itemId) }),
      [{ method: 'DELETE', path: `pantry_items?${byId(itemId)}` }],
    );
  }

  // ---- Groceries -------------------------------------------------------------------------

  /** Adds an item by hand. A standard name merges with the plan's and pantry's line for it. */
  addGrocery(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const k = this.state();
    const ingredient = k.ingredients.find((i) => normalize(i.name) === normalize(trimmed));
    const existing = k.groceries.find((g) =>
      ingredient
        ? g.ingredientId === ingredient.id
        : !g.ingredientId && g.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      if (existing.tickedAt) this.setTicked(existing.id, false);
      return;
    }
    const row = {
      id: newId(),
      ingredientId: ingredient?.id ?? null,
      name: ingredient?.name ?? trimmed,
      addedByHand: true,
      tickedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.apply(
      (s) => ({ ...s, groceries: [...s.groceries, row] }),
      [
        {
          method: 'POST',
          path: 'grocery_items',
          body: {
            id: row.id,
            ingredient_id: row.ingredientId,
            name: row.name,
            added_by_hand: true,
          },
        },
      ],
    );
  }

  /** Ticks a line off in the store, and marks it Have in the pantry. */
  tick(line: GroceryLine): void {
    const now = new Date().toISOString();
    if (line.rowId) this.setTicked(line.rowId, true, now);
    else {
      const row = {
        id: newId(),
        ingredientId: line.ingredientId,
        name: line.name,
        addedByHand: false,
        tickedAt: now,
        createdAt: now,
      };
      this.apply(
        (s) => ({ ...s, groceries: [...s.groceries, row] }),
        [
          {
            method: 'POST',
            path: 'grocery_items',
            body: {
              id: row.id,
              ingredient_id: row.ingredientId,
              name: row.name,
              added_by_hand: false,
              ticked_at: now,
            },
          },
        ],
      );
    }
    if (line.ingredientId) {
      const item = this.state().pantry.find((p) => p.ingredientId === line.ingredientId);
      if (item) {
        if (item.state !== 'have') this.setPantryState(item.id, 'have');
      } else if (line.fromPlan) {
        this.addToPantry(line.name, undefined, 'have');
      }
    }
  }

  untick(line: GroceryLine): void {
    if (line.rowId) this.setTicked(line.rowId, false);
  }

  removeGrocery(rowId: string): void {
    this.apply(
      (s) => ({ ...s, groceries: s.groceries.filter((g) => g.id !== rowId) }),
      [{ method: 'DELETE', path: `grocery_items?${byId(rowId)}` }],
    );
  }

  clearTicked(): void {
    this.apply(
      (s) => ({ ...s, groceries: s.groceries.filter((g) => !g.tickedAt) }),
      [{ method: 'DELETE', path: 'grocery_items?ticked_at=not.is.null' }],
    );
  }

  // ---- Internals -------------------------------------------------------------------------

  /** The id of a standard name, adding it to the household's names when it is new. */
  ensureIngredient(name: string): string | null {
    const wanted = normalize(name);
    if (!wanted) return null;
    const found = this.state().ingredients.find((i) => normalize(i.name) === wanted);
    if (found) return found.id;
    const ingredient = { id: newId(), name: wanted, isStaple: false };
    this.apply(
      (s) => ({
        ...s,
        ingredients: [...s.ingredients, ingredient].sort((a, b) => a.name.localeCompare(b.name)),
      }),
      [{ method: 'POST', path: 'ingredients', body: { id: ingredient.id, name: wanted } }],
    );
    return ingredient.id;
  }

  private setTicked(rowId: string, ticked: boolean, at = new Date().toISOString()): void {
    const tickedAt = ticked ? at : null;
    this.apply(
      (s) => ({
        ...s,
        groceries: s.groceries.map((g) => (g.id === rowId ? { ...g, tickedAt } : g)),
      }),
      [{ method: 'PATCH', path: `grocery_items?${byId(rowId)}`, body: { ticked_at: tickedAt } }],
    );
  }

  private patchMeal(id: string, change: Partial<PlanMeal>): void {
    const body: Record<string, unknown> = {};
    const columns: Record<string, string> = {
      cookedAt: 'cooked_at',
      lunch: 'lunch',
      hasLeftovers: 'has_leftovers',
      leftoverServings: 'leftover_servings',
      leftoversEatenAt: 'leftovers_eaten_at',
    };
    for (const [key, value] of Object.entries(change)) body[columns[key]] = value;
    this.apply(
      (s) => ({ ...s, meals: s.meals.map((m) => (m.id === id ? { ...m, ...change } : m)) }),
      [{ method: 'PATCH', path: `plan_meals?${byId(id)}`, body }],
    );
  }

  private apply(change: (k: Kitchen) => Kitchen, ops: KitchenOp[]): void {
    this.revision++;
    this.state.update(change);
    this.outbox.update((o) => [...o, ...ops]);
    this.persist();
    void this.flush();
  }

  /** Sends waiting changes in order. Stops when offline; drops (and reloads) on a refusal. */
  private async flush(): Promise<void> {
    if (this.sending() || !this.outbox().length) return;
    this.sending.set(true);
    let refusedOne = false;
    try {
      while (this.outbox().length) {
        const [op] = this.outbox();
        try {
          await this.api.send(op);
          this.offline.set(false);
        } catch (error) {
          if (isOffline(error)) {
            this.offline.set(true);
            return;
          }
          refusedOne = true;
          console.error('A kitchen change was refused', op, error);
        }
        // By identity: if the user switched mid-send, the outbox is now someone else's.
        this.outbox.update((o) => (o[0] === op ? o.slice(1) : o));
        this.persist();
      }
    } finally {
      this.sending.set(false);
    }
    if (refusedOne) {
      this.refused.set(true);
      await this.fetch();
    }
  }

  private async fetch(): Promise<void> {
    try {
      await this.flush();
      if (this.outbox().length) return;
      const startedAt = this.revision;
      const fresh = await this.api.load();
      // Something changed while it loaded: keep what's on screen, and load again.
      if (this.revision !== startedAt) {
        if (!this.outbox().length && this.loadedFor) void this.refreshSoon();
        return;
      }
      this.state.set(fresh);
      this.offline.set(false);
      this.loadFailed.set(false);
      this.ready.set(true);
      this.persist();
    } catch (error) {
      if (isOffline(error)) this.offline.set(true);
      if (!this.ready()) this.loadFailed.set(true);
    }
  }

  /** One more load after the changes in flight have settled. */
  private refreshSoon(): Promise<void> {
    this.loading ??= new Promise<void>((resolve) => setTimeout(resolve, 0))
      .then(() => this.fetch())
      .finally(() => (this.loading = null));
    return this.loading;
  }

  private restore(userId: string | null): void {
    this.state.set(EMPTY_KITCHEN);
    this.outbox.set([]);
    this.ready.set(false);
    if (!this.browser || !userId) return;
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + userId);
      if (!raw) return;
      const saved = JSON.parse(raw) as Saved;
      this.state.set({ ...EMPTY_KITCHEN, ...saved.kitchen });
      this.outbox.set(saved.outbox ?? []);
      this.ready.set(true);
    } catch {
      // A damaged copy: start from the database.
    }
  }

  private persist(): void {
    if (!this.browser || !this.loadedFor) return;
    try {
      const saved: Saved = { kitchen: this.state(), outbox: this.outbox() };
      localStorage.setItem(STORAGE_PREFIX + this.loadedFor, JSON.stringify(saved));
    } catch {
      // Storage full or blocked: changes still go to the database while online.
    }
  }
}

/** The form standard names take: lowercase, single spaces ("brown lentils"). */
export function normalize(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isOffline(error: unknown): boolean {
  return (
    (error instanceof HttpErrorResponse && error.status === 0) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
}

function isId(id: string | null): id is string {
  return !!id;
}

function newId(): string {
  return crypto.randomUUID();
}
