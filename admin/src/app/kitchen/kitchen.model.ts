import type { ScaleChoice } from '@shared/recipes/scaling/scale-recipe';
/**
 * The household's kitchen: the meal plan, the Ideas shelf, go-tos, the pantry and the grocery
 * list (supabase/migrations/20261208090000_meal_planning.sql). Field names are the app's; the
 * API maps them from the table columns.
 */

/** A standard ingredient name ("brown lentils"), shared by recipes, the pantry and groceries. */
export interface IngredientName {
  id: string;
  name: string;
  /** Assumed on hand (salt, oil): never put on the grocery list. */
  isStaple: boolean;
}

/** A published recipe, as the planner needs it. */
export interface PlanRecipe {
  id: string;
  slug: string;
  name: string;
  tags: string[];
  /** Extra meals one cook yields, from the recipe; above 0 means it usually leaves leftovers. */
  leftoverMeals: number;
  /** The standard names its ingredient lines point at. */
  ingredientIds: string[];
}

/** A quick fallback dinner with no recipe ("Pizza night"). */
export interface GoTo {
  id: string;
  name: string;
  note: string | null;
  ingredientIds: string[];
}

/** A planned dinner: queued, cooked, or (once archived) history. */
export interface PlanMeal {
  id: string;
  recipeId: string | null;
  goToId: string | null;
  position: number;
  lunch: boolean;
  hasLeftovers: boolean;
  leftoverServings: number | null;
  cookedAt: string | null;
  leftoversEatenAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  /** The size it's made at (2/3x, a 3 qt pot). Omitted for the recipe as written. */
  scale?: ScaleChoice;
}

export type PantryState = 'have' | 'low' | 'out';
export type PantryPlace = 'pantry' | 'fridge' | 'freezer';

export const PANTRY_PLACES: readonly PantryPlace[] = ['fridge', 'freezer', 'pantry'];

export const PLACE_LABELS: Record<PantryPlace, string> = {
  pantry: 'Pantry',
  fridge: 'Fridge',
  freezer: 'Freezer',
};

export const STATE_LABELS: Record<PantryState, string> = { have: 'Have', low: 'Low', out: 'Out' };

export interface PantryItem {
  id: string;
  ingredientId: string;
  state: PantryState;
  place: PantryPlace;
}

/** A row in grocery_items: something added by hand, or a tick on any line. */
export interface GroceryRow {
  id: string;
  ingredientId: string | null;
  name: string;
  addedByHand: boolean;
  tickedAt: string | null;
  createdAt: string;
}

/** Everything the household app shows, loaded together and kept for offline use. */
export interface Kitchen {
  ingredients: IngredientName[];
  recipes: PlanRecipe[];
  goTos: GoTo[];
  /** Recipe ids on the Ideas shelf. */
  ideas: string[];
  /** Open plan meals and cooked ones from the last year. */
  meals: PlanMeal[];
  pantry: PantryItem[];
  groceries: GroceryRow[];
}

export const EMPTY_KITCHEN: Kitchen = {
  ingredients: [],
  recipes: [],
  goTos: [],
  ideas: [],
  meals: [],
  pantry: [],
  groceries: [],
};

/** Whether the latest changes reached the database. */
export type SyncState = 'synced' | 'saving' | 'offline' | 'failed';
