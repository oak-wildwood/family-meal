/**
 * Guesses the standard ingredient name for a line's item ("brown lentils, rinsed" →
 * "brown lentils"), so the pantry and the shopping list can match it. An exact match
 * with one of the owner's existing names is sure; anything else is a guess the owner
 * confirms with one tap or changes.
 */

export interface NameGuess {
  /** Lowercase, as `ingredients.name` requires. Null when nothing usable was left. */
  name: string | null;
  /** True for an exact match with an existing name. */
  sure: boolean;
}

/** Words about preparation or size, not about which ingredient it is. */
const DESCRIPTORS = new Set([
  'chopped',
  'diced',
  'minced',
  'sliced',
  'grated',
  'shredded',
  'crushed',
  'peeled',
  'rinsed',
  'drained',
  'trimmed',
  'halved',
  'quartered',
  'cubed',
  'beaten',
  'softened',
  'melted',
  'divided',
  'packed',
  'sifted',
  'toasted',
  'roughly',
  'finely',
  'thinly',
  'coarsely',
  'freshly',
  'fresh',
  'large',
  'medium',
  'small',
  'extra',
  'heaping',
  'level',
  'about',
  'optional',
  'room',
  'temperature',
  'cold',
  'warm',
  'hot',
  'to',
  'taste',
  'for',
  'serving',
  'garnish',
  'plus',
  'more',
  'and',
  'or',
  'a',
  'an',
  'the',
  'of',
  'into',
  'cut',
  'pieces',
  'inch',
  'cm',
  'whole',
  // Counts and containers: "Two 10-ounce packages fresh ramen noodles" is ramen noodles.
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'package',
  'packages',
  'can',
  'cans',
  'jar',
  'jars',
  'bag',
  'bags',
  'box',
  'boxes',
]);

/**
 * Words that say which kind of an ingredient, not which ingredient: "creamy", "ripe",
 * "smoked". Only these may be dropped in front of a shorter existing name, so "ripe
 * tomatoes" can match "tomato" while "peanut butter" never matches "butter".
 */
const MODIFIERS = new Set([
  'creamy',
  'crunchy',
  'smooth',
  'ripe',
  'smoked',
  'sweet',
  'hot',
  'mild',
  'dried',
  'ground',
  'raw',
  'cooked',
  'roasted',
  'frozen',
  'canned',
  'unsalted',
  'salted',
  'unsweetened',
  'plain',
  'kosher',
  'sea',
  'flaky',
  'baby',
  'red',
  'green',
  'yellow',
  'white',
  'black',
  'dark',
  'light',
  'boneless',
  'skinless',
  'organic',
  'good',
  'quality',
]);

/** The ingredient words of an item: before the first comma, without notes in brackets or prep words. */
export function candidateName(item: string): string | null {
  const head = item
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/,|;| - | – /)[0]
    .replace(/[^a-z0-9' -]/g, ' ');
  const words = head.split(/\s+/).filter((w) => w && !DESCRIPTORS.has(w) && !/^\d/.test(w));
  const name = words.join(' ').trim();
  return name || null;
}

/** Simple English singular, enough for "carrots" → "carrot" and "tomatoes" → "tomato". */
function singular(word: string): string {
  if (/ies$/.test(word)) return word.slice(0, -3) + 'y';
  if (/(ch|sh|ss|x|o)es$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}

const singularPhrase = (phrase: string) => phrase.split(' ').map(singular).join(' ');

function endsWithName(candidate: string, name: string): boolean {
  if (!candidate.endsWith(` ${name}`)) return false;
  if (name.includes(' ')) return true;
  const dropped = candidate.slice(0, -name.length - 1).split(' ');
  return dropped.every((w) => MODIFIERS.has(w));
}

export function guessIngredientName(item: string, existing: readonly string[]): NameGuess {
  const candidate = candidateName(item);
  if (!candidate) return { name: null, sure: false };

  const exact = existing.find((n) => n === candidate);
  if (exact) return { name: exact, sure: true };

  const single = singularPhrase(candidate);
  const plural = existing.find((n) => singularPhrase(n) === single);
  if (plural) return { name: plural, sure: true };

  // The longest existing name the candidate ends with, when only words that describe it
  // come before ("smoked sweet paprika" → "sweet paprika"). English puts the ingredient
  // last, so "chicken stock" is never "chicken", and a one-word name needs every dropped
  // word to be a modifier, so "creamy peanut butter" is never "butter".
  const contained = existing
    .filter((n) => endsWithName(single, singularPhrase(n)))
    .sort((a, b) => b.length - a.length)[0];
  if (contained) return { name: contained, sure: false };

  return { name: candidate, sure: false };
}
