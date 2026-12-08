import { groceryList } from './groceries';
import { Kitchen, PANTRY_PLACES, PantryItem, PantryPlace, PantryState } from './kitchen.model';
import { capitalize } from './relative-time';

export type PantryFilter = 'all' | 'low' | 'out';

/** A pantry row as the Pantry screen shows it. */
export interface PantryRow {
  item: PantryItem;
  name: string;
  /** An open line on the grocery list stands for it ("On the grocery list"). */
  onList: boolean;
}

export interface PantryView {
  /** Fridge, Freezer, Pantry, each with its matching rows (empty places are left out). */
  places: { place: PantryPlace; rows: PantryRow[] }[];
  total: number;
  low: number;
  out: number;
}

/** The staples the empty pantry offers (design: "Start with the staples"). */
export const STARTER_STAPLES = [
  'Olive oil',
  'Salt',
  'Rice',
  'Pasta',
  'Eggs',
  'Butter',
  'Onions',
  'Garlic',
  'Milk',
  'Flour',
  'Soy sauce',
  'Canned tomatoes',
];

/** The Pantry screen's rows: grouped by place, filtered by state and a search, A to Z. */
export function pantryView(kitchen: Kitchen, query = '', filter: PantryFilter = 'all'): PantryView {
  const names = new Map(kitchen.ingredients.map((i) => [i.id, i.name]));
  const listed = new Set(
    groceryList(kitchen)
      .sections.flatMap((s) => s.lines)
      .map((l) => l.ingredientId)
      .filter((id): id is string => !!id),
  );
  const q = query.trim().toLowerCase();
  const rows = kitchen.pantry
    .map((item) => ({
      item,
      name: capitalize(names.get(item.ingredientId) ?? ''),
      onList: listed.has(item.ingredientId),
    }))
    .filter((r) => r.name)
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown = rows.filter(
    (r) =>
      (filter === 'all' || r.item.state === filter) && (!q || r.name.toLowerCase().includes(q)),
  );
  const count = (state: PantryState) => rows.filter((r) => r.item.state === state).length;
  return {
    places: PANTRY_PLACES.map((place) => ({
      place,
      rows: shown.filter((r) => r.item.place === place),
    })).filter((p) => p.rows.length),
    total: rows.length,
    low: count('low'),
    out: count('out'),
  };
}

/** "38 items · 3 low · 2 out", leaving out the zeros. */
export function pantrySummary(view: PantryView): string {
  if (!view.total) return 'Nothing tracked yet';
  const parts = [`${view.total} ${view.total === 1 ? 'item' : 'items'}`];
  if (view.low) parts.push(`${view.low} low`);
  if (view.out) parts.push(`${view.out} out`);
  return parts.join(' · ');
}

/** Standard names not yet in the pantry that start with (or contain) what was typed. */
export function pantrySuggestions(kitchen: Kitchen, typed: string, max = 5): string[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const have = new Set(kitchen.pantry.map((p) => p.ingredientId));
  const free = kitchen.ingredients.filter((i) => !have.has(i.id) && i.name.includes(q));
  free.sort(
    (a, b) =>
      Number(!a.name.startsWith(q)) - Number(!b.name.startsWith(q)) || a.name.localeCompare(b.name),
  );
  return free.slice(0, max).map((i) => capitalize(i.name));
}
