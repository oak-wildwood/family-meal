/** Ingredient names as words, for matching step text to ingredient lines. */

/** Words of the ingredient's name: before the comma, "for" or a parenthesis. */
export function nameWords(item: string): string[] {
  const name = item.split(/,|\(|\bfor\b/i)[0];
  return words(name).filter((w) => !DESCRIPTORS.has(w));
}

/** Lowercase words with simple plurals folded to the singular. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ]+/g) ?? []).map(singular);
}

export function singular(w: string): string {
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
