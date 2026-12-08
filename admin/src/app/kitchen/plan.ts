import { GoTo, Kitchen, PantryState, PlanMeal, PlanRecipe } from './kitchen.model';

/** A recipe or a go-to, keyed the same way everywhere ("r:<id>", "g:<id>"). */
export type MealKey = `r:${string}` | `g:${string}`;

export function mealKey(meal: Pick<PlanMeal, 'recipeId' | 'goToId'>): MealKey {
  return meal.recipeId ? `r:${meal.recipeId}` : `g:${meal.goToId}`;
}

/** The plan's dinners still to cook, top first. */
export function queued(meals: PlanMeal[]): PlanMeal[] {
  return meals
    .filter((m) => !m.archivedAt && !m.cookedAt)
    .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
}

/** Cooked this plan: crossed off, still shown, oldest first. */
export function cookedThisPlan(meals: PlanMeal[]): PlanMeal[] {
  return meals
    .filter((m) => !m.archivedAt && m.cookedAt)
    .sort((a, b) => a.cookedAt!.localeCompare(b.cookedAt!));
}

/** Cooked meals whose leftovers nobody has marked eaten: "In the fridge". */
export function inTheFridge(meals: PlanMeal[]): PlanMeal[] {
  return meals
    .filter((m) => m.cookedAt && m.hasLeftovers && !m.leftoversEatenAt)
    .sort((a, b) => b.cookedAt!.localeCompare(a.cookedAt!));
}

/** Every cooked meal, newest first. */
export function history(meals: PlanMeal[]): PlanMeal[] {
  return meals.filter((m) => m.cookedAt).sort((a, b) => b.cookedAt!.localeCompare(a.cookedAt!));
}

/** When each recipe and go-to was last cooked. */
export function lastHad(meals: PlanMeal[]): Map<MealKey, string> {
  const last = new Map<MealKey, string>();
  for (const m of meals) {
    if (!m.cookedAt) continue;
    const key = mealKey(m);
    const seen = last.get(key);
    if (!seen || m.cookedAt > seen) last.set(key, m.cookedAt);
  }
  return last;
}

/** "5 dinners planned · 2 cooked · leftovers from 1", leaving out the parts that are zero. */
export function planSummary(meals: PlanMeal[]): string {
  const open = meals.filter((m) => !m.archivedAt);
  const cooked = open.filter((m) => m.cookedAt).length;
  const fridge = inTheFridge(meals).length;
  const parts = [`${open.length} ${open.length === 1 ? 'dinner' : 'dinners'} planned`];
  if (cooked) parts.push(`${cooked} cooked`);
  if (fridge) parts.push(`leftovers from ${fridge}`);
  return parts.join(' · ');
}

/** Looks up what a plan meal is. */
export class MealIndex {
  private readonly recipes: Map<string, PlanRecipe>;
  private readonly goTos: Map<string, GoTo>;

  constructor(kitchen: Pick<Kitchen, 'recipes' | 'goTos'>) {
    this.recipes = new Map(kitchen.recipes.map((r) => [r.id, r]));
    this.goTos = new Map(kitchen.goTos.map((g) => [g.id, g]));
  }

  recipe(meal: Pick<PlanMeal, 'recipeId'>): PlanRecipe | undefined {
    return meal.recipeId ? this.recipes.get(meal.recipeId) : undefined;
  }

  goTo(meal: Pick<PlanMeal, 'goToId'>): GoTo | undefined {
    return meal.goToId ? this.goTos.get(meal.goToId) : undefined;
  }

  name(meal: Pick<PlanMeal, 'recipeId' | 'goToId'>): string {
    return this.recipe(meal)?.name ?? this.goTo(meal)?.name ?? 'A removed recipe';
  }

  ingredientIds(meal: Pick<PlanMeal, 'recipeId' | 'goToId'>): string[] {
    return this.recipe(meal)?.ingredientIds ?? this.goTo(meal)?.ingredientIds ?? [];
  }
}

/**
 * What a queued meal needs that the pantry marks Low or Out, by ingredient id, so the card can
 * say "Needs lemons". Ingredients the pantry doesn't list aren't flagged here (the grocery list
 * still has them), or nearly every card would need something.
 */
export function pantryNeeds(
  ingredientIds: string[],
  pantryState: Map<string, PantryState>,
): string[] {
  return [...new Set(ingredientIds)].filter((id) => {
    const state = pantryState.get(id);
    return state === 'low' || state === 'out';
  });
}

/** Positions for a new meal at the end or the top of the queue. */
export function positionFor(where: 'end' | 'top', queue: PlanMeal[]): number {
  if (!queue.length) return 1;
  return where === 'top' ? queue[0].position - 1 : queue[queue.length - 1].position + 1;
}

/** The queue with one meal moved by `by` places (−1 up, +1 down), or null at an end. */
export function moved(queue: PlanMeal[], id: string, by: number): PlanMeal[] | null {
  const from = queue.findIndex((m) => m.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= queue.length) return null;
  const next = [...queue];
  const [meal] = next.splice(from, 1);
  next.splice(to, 0, meal);
  return next;
}

/**
 * Where a meal dragged from index `from` ends up when dropped in `slot`: the gap before the
 * card at that index, or `queue.length` for after the last card. Null when the drop leaves it
 * where it was (the gap just before or just after it).
 */
export function dropIndex(from: number, slot: number): number | null {
  if (slot === from || slot === from + 1) return null;
  return slot > from ? slot - 1 : slot;
}

/** The queue with `id` placed at index `to` (a drop). */
export function placed(queue: PlanMeal[], id: string, to: number): PlanMeal[] {
  const next = queue.filter((m) => m.id !== id);
  const meal = queue.find((m) => m.id === id);
  if (!meal) return queue;
  next.splice(Math.max(0, Math.min(to, next.length)), 0, meal);
  return next;
}
