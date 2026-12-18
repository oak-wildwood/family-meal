/**
 * Turns a scaled amount into something a cook can measure: "1/4 cup + 2 tablespoons",
 * not "0.375 cup". Volume, US weight and metric units are understood; any other unit
 * ("slices", "can (14 oz)") keeps its word and rounds its count.
 */
import { formatQuantity } from '../format';

type Kind = 'volume' | 'weight' | 'mass' | 'liquid';

interface UnitDef {
  kind: Kind;
  /** Size in the kind's base unit: teaspoons, ounces, grams or milliliters. */
  size: number;
  long: [singular: string, plural: string];
  abbr: string;
}

const DEFS: Record<string, UnitDef> = {
  teaspoon: { kind: 'volume', size: 1, long: ['teaspoon', 'teaspoons'], abbr: 'tsp' },
  tablespoon: { kind: 'volume', size: 3, long: ['tablespoon', 'tablespoons'], abbr: 'tbsp' },
  'fluid ounce': { kind: 'volume', size: 6, long: ['fluid ounce', 'fluid ounces'], abbr: 'fl oz' },
  cup: { kind: 'volume', size: 48, long: ['cup', 'cups'], abbr: 'cup' },
  pint: { kind: 'volume', size: 96, long: ['pint', 'pints'], abbr: 'pt' },
  quart: { kind: 'volume', size: 192, long: ['quart', 'quarts'], abbr: 'qt' },
  ounce: { kind: 'weight', size: 1, long: ['ounce', 'ounces'], abbr: 'oz' },
  pound: { kind: 'weight', size: 16, long: ['pound', 'pounds'], abbr: 'lb' },
  gram: { kind: 'mass', size: 1, long: ['gram', 'grams'], abbr: 'g' },
  kilogram: { kind: 'mass', size: 1000, long: ['kilogram', 'kilograms'], abbr: 'kg' },
  milliliter: { kind: 'liquid', size: 1, long: ['milliliter', 'milliliters'], abbr: 'ml' },
  liter: { kind: 'liquid', size: 1000, long: ['liter', 'liters'], abbr: 'l' },
};

/** Spellings, lowercased, mapped to a DEFS name. "T" and "t" are handled before lowercasing. */
const ALIASES: Record<string, string> = {
  tsp: 'teaspoon',
  tsps: 'teaspoon',
  teaspoon: 'teaspoon',
  teaspoons: 'teaspoon',
  tbsp: 'tablespoon',
  tbsps: 'tablespoon',
  tbs: 'tablespoon',
  tbl: 'tablespoon',
  tablespoon: 'tablespoon',
  tablespoons: 'tablespoon',
  'fl oz': 'fluid ounce',
  'fl. oz': 'fluid ounce',
  'fluid ounce': 'fluid ounce',
  'fluid ounces': 'fluid ounce',
  c: 'cup',
  cup: 'cup',
  cups: 'cup',
  pt: 'pint',
  pint: 'pint',
  pints: 'pint',
  qt: 'quart',
  quart: 'quart',
  quarts: 'quart',
  oz: 'ounce',
  ounce: 'ounce',
  ounces: 'ounce',
  lb: 'pound',
  lbs: 'pound',
  pound: 'pound',
  pounds: 'pound',
  g: 'gram',
  gram: 'gram',
  grams: 'gram',
  gr: 'gram',
  kg: 'kilogram',
  kilogram: 'kilogram',
  kilograms: 'kilogram',
  ml: 'milliliter',
  milliliter: 'milliliter',
  milliliters: 'milliliter',
  millilitre: 'milliliter',
  millilitres: 'milliliter',
  l: 'liter',
  liter: 'liter',
  liters: 'liter',
  litre: 'liter',
  litres: 'liter',
};

interface KnownUnit {
  def: UnitDef;
  /** The recipe wrote "tbsp" rather than "tablespoons": answer in kind. */
  abbr: boolean;
}

export function knownUnit(unit: string | undefined): KnownUnit | undefined {
  if (!unit) return undefined;
  const raw = unit.trim();
  if (raw === 'T') return { def: DEFS['tablespoon'], abbr: true };
  if (raw === 't') return { def: DEFS['teaspoon'], abbr: true };
  const key = raw.toLowerCase().replace(/\.$/, '');
  const name = ALIASES[key];
  if (!name) return undefined;
  const def = DEFS[name];
  return { def, abbr: key !== def.long[0] && key !== def.long[1] };
}

/** One measured piece: `qty` of `unit`, already in the words to show. */
export interface Piece {
  qty: number;
  unit?: string;
}

/** "1 1/2", "1/4", "1.25" (metric). */
export function formatNumber(qty: number, metric = false): string {
  return metric ? String(Math.round(qty * 100) / 100) : formatQuantity(qty);
}

export function formatPieces(pieces: readonly Piece[], metric = false): string {
  return pieces
    .map((p) => [formatNumber(p.qty, metric), p.unit].filter(Boolean).join(' '))
    .join(' + ');
}

/**
 * `qty` of `unit`, as pieces to measure. With `keepUnit` (the recipe at its own size) the
 * unit stays as written when the number is one a cook can read ("1/3 cup"); otherwise the
 * friendliest unit wins.
 */
export function measure(qty: number, unit: string | undefined, keepUnit = false): Measured {
  const known = knownUnit(unit);
  if (!known) {
    const n = keepUnit ? qty : roundCount(qty, !unit);
    return { pieces: [{ qty: n, unit: agree(unit, n) }], metric: false };
  }

  const { def, abbr } = known;
  const name = (d: UnitDef, n: number) => (abbr ? abbrFor(d, n) : n > 1 ? d.long[1] : d.long[0]);
  const metric = def.kind === 'mass' || def.kind === 'liquid';

  if (keepUnit && (metric || !formatQuantity(qty).includes('.'))) {
    return { pieces: [{ qty, unit: name(def, qty) }], metric };
  }

  const base = qty * def.size;
  const parts =
    def.kind === 'volume'
      ? volume(base)
      : def.kind === 'weight'
        ? weight(base)
        : metricParts(base, def.kind);
  return {
    pieces: parts.map(([n, u]) => ({ qty: n, unit: name(DEFS[u], n) })),
    metric,
  };
}

export interface Measured {
  pieces: Piece[];
  /** Metric amounts show decimals, not fractions. */
  metric: boolean;
}

export function formatMeasured(m: Measured): string {
  if (m.pieces.length === 1 && m.pieces[0].qty === 0) return 'a pinch';
  return formatPieces(m.pieces, m.metric);
}

function abbrFor(def: UnitDef, n: number): string {
  return def.abbr === 'cup' && n > 1 ? 'cups' : def.abbr;
}

type Part = [qty: number, unit: keyof typeof DEFS];

const roundTo = (x: number, step: number) => Math.round(x / step) * step;
const off = (got: number, want: number) => Math.abs(got - want) / want;

/** Close enough to call it that measure. */
const CLOSE = 0.05;

/** Teaspoons in, measuring spoons and cups out. */
function volume(tsp: number): Part[] {
  if (tsp < 3) {
    // Measuring spoon sets go 1/8, 1/4, 1/2, 1: eighths only below 1/4.
    const q = tsp < 0.25 ? roundTo(tsp, 1 / 8) : roundTo(tsp, 1 / 4);
    return q >= 3 ? [[1, 'tablespoon']] : [[q, 'teaspoon']];
  }
  if (tsp < 12) {
    const tbsp = roundTo(tsp / 3, 1 / 2);
    if (off(tbsp * 3, tsp) <= CLOSE) return [[tbsp, 'tablespoon']];
    let whole = Math.floor(tsp / 3);
    let rest = roundTo(tsp - whole * 3, 1 / 2);
    if (rest >= 3) [whole, rest] = [whole + 1, 0];
    return rest
      ? [
          [whole, 'tablespoon'],
          [rest, 'teaspoon'],
        ]
      : [[whole, 'tablespoon']];
  }

  const cups = tsp / 48;
  const singles = [roundTo(cups, 1 / 4), roundTo(cups, 1 / 3)].filter((c) => c > 0);
  const single = singles.reduce((a, b) => (off(b * 48, tsp) < off(a * 48, tsp) ? b : a));
  if (off(single * 48, tsp) <= CLOSE) return [[single, 'cup']];

  // A cup measure under the amount, topped up with tablespoons: 1/4 cup + 2 tablespoons.
  let best: Part[] = [[single, 'cup']];
  let bestOff = off(single * 48, tsp);
  for (const step of [1 / 4, 1 / 3]) {
    const c = Math.floor(cups / step + 1e-9) * step;
    if (c <= 0) continue;
    const tb = roundTo((tsp - c * 48) / 3, 1 / 2);
    if (tb <= 0 || tb >= 4) continue;
    const e = off(c * 48 + tb * 3, tsp);
    if (e < bestOff - 1e-9)
      [best, bestOff] = [
        [
          [c, 'cup'],
          [tb, 'tablespoon'],
        ],
        e,
      ];
  }
  return best;
}

/** Ounces in, ounces or pounds out. */
function weight(oz: number): Part[] {
  if (oz >= 16) {
    const lb = roundTo(oz / 16, 1 / 4);
    if (off(lb * 16, oz) <= CLOSE) return [[lb, 'pound']];
    let whole = Math.floor(oz / 16);
    let rest = Math.round(oz - whole * 16);
    if (rest >= 16) [whole, rest] = [whole + 1, 0];
    return rest
      ? [
          [whole, 'pound'],
          [rest, 'ounce'],
        ]
      : [[whole, 'pound']];
  }
  if (oz < 4) return [[Math.max(roundTo(oz, 1 / 4), 1 / 8), 'ounce']];
  return [[Math.round(oz), 'ounce']];
}

function metricParts(base: number, kind: 'mass' | 'liquid'): Part[] {
  const [small, big] =
    kind === 'mass' ? (['gram', 'kilogram'] as const) : (['milliliter', 'liter'] as const);
  if (base >= 1000) return [[roundTo(base / 1000, 0.05), big]];
  const step = base < 10 ? 0.5 : base < 100 ? 5 : 10;
  return [[Math.max(roundTo(base, step), step), small]];
}

/**
 * A count with no measuring unit ("onion", "slices") rounds to a half, or a quarter under
 * one; under one, a word unit ("can") may also be a third.
 */
export function roundCount(qty: number, bare: boolean): number {
  if (bare || qty >= 1) return qty < 1 ? Math.max(roundTo(qty, 1 / 4), 1 / 4) : roundTo(qty, 1 / 2);
  const q4 = roundTo(qty, 1 / 4);
  const q3 = roundTo(qty, 1 / 3);
  const q = Math.abs(q3 - qty) < Math.abs(q4 - qty) ? q3 : q4;
  return Math.max(q, 1 / 4);
}

/** A word unit agreeing with its count: "1 slice", "2 slices", "2 cans (14 oz)". */
export function agree(unit: string | undefined, qty: number): string | undefined {
  if (!unit) return unit;
  const [, head, tail] = unit.match(/^(\S+)(.*)$/) ?? [, unit, ''];
  return (qty > 1 ? plural(head!) : singular(head!)) + tail;
}

const IRREGULAR: Record<string, string> = {
  leaf: 'leaves',
  loaf: 'loaves',
  knife: 'knives',
  half: 'halves',
  potato: 'potatoes',
  tomato: 'tomatoes',
  mango: 'mangoes',
  dash: 'dashes',
  pinch: 'pinches',
  bunch: 'bunches',
  box: 'boxes',
  radish: 'radishes',
};
const IRREGULAR_BACK = Object.fromEntries(Object.entries(IRREGULAR).map(([s, p]) => [p, s]));

/** Words that are already uncountable or plural-looking singulars. */
const INVARIANT = new Set([
  'asparagus',
  'hummus',
  'couscous',
  'molasses',
  'swiss',
  'chives',
  'grass',
  'fish',
  'shrimp',
  'squash',
]);

export function plural(word: string): string {
  const w = word.toLowerCase();
  if (INVARIANT.has(w) || IRREGULAR_BACK[w] || (w.endsWith('s') && !w.endsWith('ss'))) return word;
  if (IRREGULAR[w]) return matchCase(word, IRREGULAR[w]);
  if (/[^aeiou]y$/.test(w)) return word.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/.test(w)) return word + 'es';
  return word + 's';
}

export function singular(word: string): string {
  const w = word.toLowerCase();
  if (INVARIANT.has(w) || w.length <= 3 || w.endsWith('ss')) return word;
  if (IRREGULAR_BACK[w]) return matchCase(word, IRREGULAR_BACK[w]);
  if (w.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/(ches|shes|xes|sses|zes)$/.test(w)) return word.slice(0, -2);
  if (w.endsWith('s')) return word.slice(0, -1);
  return word;
}

function matchCase(like: string, word: string): string {
  return like[0] === like[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

/** Every spelling `knownUnit` understands, for finding amounts in text. */
export function unitSpellings(): string[] {
  // Single letters ("c", "t", "l") are too easy to misread in prose; "g" is common enough.
  return Object.keys(ALIASES).filter((u) => u.length > 1 || u === 'g');
}
