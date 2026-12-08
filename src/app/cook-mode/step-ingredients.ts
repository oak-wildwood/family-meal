import type { Ingredient, Step } from '@shared/recipes/recipe.model';

/**
 * Finds the ingredients each step uses by matching ingredient names against the step text.
 * Steps carry no links to ingredients, so this is a best guess: cook mode always keeps the
 * full list one tap away for the lines it misses.
 *
 * The rules, in order, for each step:
 * 1. Whole name: the ingredient's name (before the comma or "for", minus words like "fresh"
 *    or "chopped") appears in the text, longest names first. "green onion" claims its
 *    "onion", so plain "onion" only matches a different "onion" in the text.
 * 2. Distinctive word: a word of the name that no other ingredient has ("vanilla" for
 *    vanilla extract, "flour" for all-purpose flour).
 * 3. Head word: a shared word that ends exactly one ingredient's name ("clams" for chopped
 *    razor clams rather than clam juice).
 * A name listed more than once (in different groups) matches every line with that name.
 * Plurals match singulars. Words found in rule 1 aren't reused by rules 2 and 3, and no rule
 * matches right after "no", "not", "without" or "don't" ("Don't salt yet").
 */
export function stepIngredients(ingredients: readonly Ingredient[], steps: readonly Step[]) {
  const names = ingredients.map((i) => nameWords(i.item));
  const owners = new Map<string, number[]>();
  names.forEach((words, k) =>
    new Set(words).forEach((w) => owners.set(w, [...(owners.get(w) ?? []), k])),
  );
  // Longest names first, so "green onion" takes its words before "onion" looks.
  const byLength = names.map((_, k) => k).sort((a, b) => names[b].length - names[a].length);

  return steps.map((step) => {
    const text = words(step.text);
    const used = new Set<number>();
    const found = new Set<number>();

    for (const k of byLength) {
      const name = names[k];
      if (!name.length || found.has(k)) continue;
      for (let at = 0; at + name.length <= text.length; at++) {
        if (negated(text, at)) continue;
        if (!name.every((w, j) => !used.has(at + j) && text[at + j] === w)) continue;
        name.forEach((_, j) => used.add(at + j));
        // The same name in two groups (butter for the crust and the filling): the text
        // can't say which, so list both and let the group labels tell them apart.
        names.forEach((other, o) => {
          if (other.join(' ') === name.join(' ')) found.add(o);
        });
        break;
      }
    }

    text.forEach((w, p) => {
      if (used.has(p) || GENERIC.has(w) || negated(text, p)) return;
      const who = owners.get(w) ?? [];
      if (who.length === 1) {
        found.add(who[0]);
        return;
      }
      const heads = who.filter((k) => names[k].at(-1) === w);
      if (heads.length === 1) found.add(heads[0]);
    });

    return [...found].sort((a, b) => a - b).map((k) => ingredients[k]);
  });
}

function negated(text: string[], p: number): boolean {
  const before = text[p - 1];
  return NEGATIONS.has(before) || (before === 't' && text[p - 2] === 'don');
}

const NEGATIONS = new Set(['no', 'not', 'without']);

/** Words of the ingredient's name: before the comma, "for" or a parenthesis. */
function nameWords(item: string): string[] {
  const name = item.split(/,|\(|\bfor\b/i)[0];
  return words(name).filter((w) => !DESCRIPTORS.has(w));
}

/** Lowercase words with simple plurals folded to the singular. */
function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ]+/g) ?? []).map(singular);
}

function singular(w: string): string {
  if (w.length <= 3 || w.endsWith('ss')) return w;
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** Words that describe an ingredient rather than name it. */
const DESCRIPTORS = new Set(
  (
    'a an and or of the to large small medium big fresh freshly dried ground whole chopped ' +
    'minced diced sliced grated shredded crushed melted softened packed unsalted salted kosher ' +
    'extra virgin cold warm hot room temperature optional divided about plus more finely ' +
    'roughly thinly peeled cooked raw boneless skinless'
  )
    .split(' ')
    .map(singular),
);

/** Words too common in steps to pin a line on by themselves. */
const GENERIC = new Set(['water', 'juice', 'oil', 'sauce', 'leaf', 'leave', 'cup', 'pan']);
