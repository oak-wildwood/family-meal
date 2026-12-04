/**
 * Splits an imported ingredient line into the quantity, unit and item the recipe page
 * and the JSON-LD use ("1 1/2 cups brown lentils, rinsed" → 1.5, "cups", "brown lentils,
 * rinsed"). The JSON-LD rebuilds the line from the three parts, so a split that loses
 * nothing round-trips. Anything the parser had to guess at is marked unsure, and the
 * review screen asks the owner to confirm it.
 */

export interface SplitLine {
  qty?: number;
  unit?: string;
  item: string;
  /** False when the split is a guess: a range, an odd quantity, or a number left in the item. */
  sure: boolean;
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join('');

/** Units as cooks write them, longest first so "tablespoons" wins over "tablespoon". */
const UNITS = [
  'tablespoons',
  'tablespoon',
  'tbsps',
  'tbsp',
  'tbs',
  'tbl',
  'teaspoons',
  'teaspoon',
  'tsps',
  'tsp',
  'cups',
  'cup',
  'fluid ounces',
  'fluid ounce',
  'fl oz',
  'ounces',
  'ounce',
  'oz',
  'pounds',
  'pound',
  'lbs',
  'lb',
  'kilograms',
  'kilogram',
  'kg',
  'grams',
  'gram',
  'g',
  'milliliters',
  'milliliter',
  'millilitres',
  'millilitre',
  'ml',
  'liters',
  'liter',
  'litres',
  'litre',
  'l',
  'pints',
  'pint',
  'quarts',
  'quart',
  'qt',
  'gallons',
  'gallon',
  'cloves',
  'clove',
  'cans',
  'can',
  'jars',
  'jar',
  'packages',
  'package',
  'pkg',
  'sticks',
  'stick',
  'slices',
  'slice',
  'sprigs',
  'sprig',
  'bunches',
  'bunch',
  'heads',
  'head',
  'stalks',
  'stalk',
  'pinches',
  'pinch',
  'dashes',
  'dash',
  'handfuls',
  'handful',
  'knobs',
  'knob',
  'pieces',
  'piece',
].sort((a, b) => b.length - a.length);

const NUMBER = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s*[${FRACTION_CHARS}]?|[${FRACTION_CHARS}]|\\.\\d+)`;
const QTY = new RegExp(`^(${NUMBER})(?:\\s*(?:-|–|—|to)\\s*(${NUMBER}))?\\s*`, 'i');
const UNIT = new RegExp(
  `^(${UNITS.map((u) => u.replace(' ', '\\s+')).join('|')})\\.?(?=\\s|$|\\()(\\s*\\([^)]*\\))?\\s*`,
  'i',
);

const ALT_MEASURE = new RegExp(`^\\/\\s*(${NUMBER})\\s*`);

export function parseQuantity(raw: string): number | undefined {
  const s = raw.trim();
  const mixedUnicode = s.match(new RegExp(`^(\\d+)\\s*([${FRACTION_CHARS}])$`));
  if (mixedUnicode) return Number(mixedUnicode[1]) + UNICODE_FRACTIONS[mixedUnicode[2]];
  if (UNICODE_FRACTIONS[s] !== undefined) return UNICODE_FRACTIONS[s];
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed)
    return Number(mixed[2]) && Number(mixed[3])
      ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
      : undefined;
  const fraction = s.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** A reference to the source's own notes ("(Note 2)", "(see notes)"), which don't come along. */
const NOTE_REF = /^(?:see\s+)?(?:recipe\s+)?notes?(?:\s*\d+)?(?:\s+below)?\.?$/i;

/**
 * Tidies the bracketed notes recipe plugins leave in a line. WP Recipe Maker writes its
 * notes field as "(, minced)", so "2 garlic cloves (, minced)" becomes "2 garlic cloves,
 * minced". Empty brackets and references to the source's numbered notes are dropped.
 */
export function tidyIngredientLine(line: string): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '(') {
      out += line[i++];
      continue;
    }
    // Find the matching close bracket; an unbalanced one is left as written.
    let depth = 0;
    let end = -1;
    for (let j = i; j < line.length; j++) {
      if (line[j] === '(') depth++;
      else if (line[j] === ')' && --depth === 0) {
        end = j;
        break;
      }
    }
    if (end < 0) {
      out += line.slice(i);
      break;
    }
    const inner = tidyIngredientLine(line.slice(i + 1, end)).trim();
    i = end + 1;
    if (!inner || /^[,;\s]*$/.test(inner) || NOTE_REF.test(inner)) continue;
    const leading = inner.match(/^[,;]\s*/);
    out += leading ? `, ${inner.slice(leading[0].length)}` : `(${inner})`;
  }
  return out
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;)])/g, '$1')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/[,;]\s*$/, '')
    .trim();
}

export function splitIngredientLine(line: string): SplitLine {
  let rest = tidyIngredientLine(line.replace(/\s+/g, ' '))
    .replace(/^[-•*▢□]\s*/, '')
    .trim();
  let sure = true;
  let qty: number | undefined;
  let unit: string | undefined;

  const q = rest.match(QTY);
  if (q) {
    qty = parseQuantity(q[1]);
    if (qty === undefined) return { item: rest, sure: false };
    // "1-2 cloves": the page shows one number, so keep the first and ask.
    if (q[2]) sure = false;
    rest = rest.slice(q[0].length);
    const u = rest.match(UNIT);
    if (u) {
      unit = (u[1] + (u[2] ?? '')).replace(/\s+/g, ' ').trim();
      rest = rest.slice(u[0].length);
      // A second measure after a slash ("30 g / 2 tbsp butter") is the same amount written
      // another way. It is dropped: kept in the unit or the item it wouldn't change when the
      // quantity does ("60 g (2 tbsp)"). The draft keeps the source line as `original`.
      const alt = !u[2] && rest.match(ALT_MEASURE);
      if (alt) {
        const altUnit = rest.slice(alt[0].length).match(UNIT);
        if (altUnit && !altUnit[2]) {
          rest = rest.slice(alt[0].length + altUnit[0].length);
        }
      }
    }
  }

  rest = rest.replace(/^of\s+/i, '').trim();
  if (!rest) return { item: line.trim(), sure: false };
  // A number still in the item ("2 (14 oz) cans", "3 x 400g") is a split the parser didn't understand.
  if (/^\(?\d/.test(rest) || /^x\s*\d/i.test(rest)) sure = false;
  return { ...(qty !== undefined && { qty }), ...(unit && { unit }), item: rest, sure };
}

/**
 * Text from the source page's own controls that a scrape or a paste can pick up as an
 * ingredient line ("Deselect All" from a shopping-list checklist). Matched against the
 * whole line only, so a real ingredient that contains one of these words stays.
 */
const PAGE_CONTROLS = new Set([
  'select all',
  'deselect all',
  'unselect all',
  'check all',
  'uncheck all',
  'clear all',
  'add to list',
  'add to shopping list',
  'add all to list',
  'add all to shopping list',
  'add all to cart',
  'add to cart',
  'shop ingredients',
  'jump to recipe',
  'print recipe',
  'save recipe',
  'advertisement',
  'us customary',
  'metric',
  '1x 2x 3x',
  '½x 1x 2x',
]);

/** True for a line that is the page's interface, not an ingredient. */
export function isPageControl(line: string): boolean {
  const t = line
    .toLowerCase()
    .replace(/[.:!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return PAGE_CONTROLS.has(t);
}
