import { Kitchen, PantryPlace, PantryState } from './kitchen.model';
import { MealIndex, queued } from './plan';
import { Section, SECTIONS, sectionFor } from './sections';

/** One line on the grocery list. Lines for the same ingredient merge into one. */
export interface GroceryLine {
  /** "i:<ingredient id>" or "n:<lowercase name>". */
  key: string;
  ingredientId: string | null;
  name: string;
  section: Section;
  /** Why it is on the list: "For Chili", "Low in the pantry", "Added". */
  why: string;
  /** The grocery_items row behind it, if any (a hand-added item or a tick). */
  rowId: string | null;
  ticked: boolean;
  fromPlan: boolean;
  fromPantry: boolean;
  addedByHand: boolean;
}

export interface GroceryList {
  /** Sections that have lines to buy, in store order. */
  sections: { section: Section; lines: GroceryLine[] }[];
  toBuy: number;
  ticked: GroceryLine[];
}

const PANTRY_WHY: Record<Exclude<PantryState, 'have'>, string> = {
  low: 'Low in the pantry',
  out: 'Out in the pantry',
};

/**
 * The shopping list from three sources (the design's Groceries screen):
 *
 * - **From the plan:** ingredients of queued meals that the pantry marks Low or Out, or
 *   doesn't list. Staples (salt, oil) never.
 * - **From the pantry:** items marked Low or Out.
 * - **Added by hand:** rows in grocery_items.
 *
 * A ticked row stands in for its line until "Clear ticked", whatever the plan and pantry say.
 */
export function groceryList(kitchen: Kitchen): GroceryList {
  const names = new Map(kitchen.ingredients.map((i) => [i.id, i]));
  const pantry = new Map(kitchen.pantry.map((p) => [p.ingredientId, p]));
  const index = new MealIndex(kitchen);
  const lines = new Map<string, GroceryLine>();
  const forMeals = new Map<string, string[]>();

  const line = (ingredientId: string, place?: PantryPlace): GroceryLine | null => {
    const name = names.get(ingredientId);
    if (!name) return null;
    const key = `i:${ingredientId}`;
    let found = lines.get(key);
    if (!found) {
      found = {
        key,
        ingredientId,
        name: name.name,
        section: sectionFor(name.name, place ?? pantry.get(ingredientId)?.place),
        why: '',
        rowId: null,
        ticked: false,
        fromPlan: false,
        fromPantry: false,
        addedByHand: false,
      };
      lines.set(key, found);
    }
    return found;
  };

  for (const meal of queued(kitchen.meals)) {
    for (const id of new Set(index.ingredientIds(meal))) {
      if (names.get(id)?.isStaple) continue;
      const state = pantry.get(id)?.state;
      if (state === 'have') continue;
      const found = line(id);
      if (!found) continue;
      found.fromPlan = true;
      const meals = forMeals.get(id) ?? [];
      const mealName = index.name(meal);
      if (!meals.includes(mealName)) meals.push(mealName);
      forMeals.set(id, meals);
    }
  }

  for (const item of kitchen.pantry) {
    if (item.state === 'have') continue;
    const found = line(item.ingredientId, item.place);
    if (found) found.fromPantry = true;
  }

  for (const row of kitchen.groceries) {
    const key = row.ingredientId ? `i:${row.ingredientId}` : `n:${row.name.toLowerCase()}`;
    const found = lines.get(key) ?? {
      key,
      ingredientId: row.ingredientId,
      name: (row.ingredientId && names.get(row.ingredientId)?.name) || row.name,
      section: sectionFor(
        row.name,
        row.ingredientId ? pantry.get(row.ingredientId)?.place : undefined,
      ),
      why: '',
      rowId: null,
      ticked: false,
      fromPlan: false,
      fromPantry: false,
      addedByHand: false,
    };
    found.rowId = row.id;
    found.ticked = !!row.tickedAt;
    found.addedByHand = row.addedByHand;
    lines.set(key, found);
  }

  for (const found of lines.values()) {
    const parts: string[] = [];
    const meals = found.ingredientId ? forMeals.get(found.ingredientId) : undefined;
    if (meals?.length) parts.push(`For ${meals.join(', ')}`);
    const state = found.ingredientId ? pantry.get(found.ingredientId)?.state : undefined;
    if (state === 'low' || state === 'out') {
      parts.push(meals?.length ? state : PANTRY_WHY[state]);
    }
    if (!parts.length && found.addedByHand) parts.push('Added');
    found.why = parts.join(' · ');
  }

  const all = [...lines.values()].sort((a, b) => a.name.localeCompare(b.name));
  const open = all.filter((l) => !l.ticked);
  return {
    sections: SECTIONS.map((section) => ({
      section,
      lines: open.filter((l) => l.section === section),
    })).filter((s) => s.lines.length),
    toBuy: open.length,
    ticked: all.filter((l) => l.ticked),
  };
}

/** What adding a meal would put on the list: its ingredients the pantry lacks or runs low on. */
export function wouldAdd(kitchen: Kitchen, ingredientIds: string[]): string[] {
  const names = new Map(kitchen.ingredients.map((i) => [i.id, i]));
  const pantry = new Map(kitchen.pantry.map((p) => [p.ingredientId, p.state]));
  return [...new Set(ingredientIds)]
    .filter((id) => names.has(id) && !names.get(id)!.isStaple && pantry.get(id) !== 'have')
    .map((id) => names.get(id)!.name)
    .sort();
}

/** The list as plain text, one item per line, for pasting into another app (AnyList). */
export function asPlainText(list: GroceryList): string {
  return list.sections.flatMap((s) => s.lines.map((l) => l.name)).join('\n');
}
