/**
 * Eggs come in sizes, so a scaled egg count picks the size that fits: 2/3 of 2 large eggs
 * is 1 jumbo egg, not "1 1/3 eggs". When no whole eggs fit, the rest is beaten egg by the
 * tablespoon (a large egg is about 3 tablespoons).
 */
import { formatQuantity } from '../format';
import { Ingredient } from '../recipe.model';

/** US sizes by minimum weight per egg, in ounces (a dozen large weighs 24 oz). */
const SIZES = [
  ['medium', 1.75],
  ['large', 2],
  ['extra-large', 2.25],
  ['jumbo', 2.5],
] as const;
type Size = (typeof SIZES)[number][0];

const SIZE_WORD = /\b(extra[- ]large|jumbo|large|medium)\s+/i;

/** Within this much of the scaled weight, whole eggs of some size will do. */
const FITS = 0.07;
/** A large egg, beaten, is about this many tablespoons. */
const TBSP_PER_LARGE = 3;

/**
 * A whole-egg line: "2 large eggs, room temperature". The name has to end in "egg(s)", so
 * yolks, whites and egg roll wrappers scale as plain counts.
 */
export function isEggLine(line: Ingredient): boolean {
  const name = line.item.split(/,|\(/)[0].trim();
  return line.qty !== undefined && !line.unit && /\beggs?$/i.test(name);
}

export interface ScaledEggs {
  /** The line to show: "1 jumbo egg, room temperature". */
  text: string;
  /** The eggs without the rest of the line, for a step: "1 jumbo egg". */
  eggs: string;
  /** The line split the way the page shows it: "1" and "jumbo egg, room temperature". */
  amount: string;
  item: string;
  /** "about 1 1/3 large eggs", when the size or count isn't the plain product. */
  note?: string;
}

export function scaleEggs(line: Ingredient, factor: number): ScaledEggs {
  const was = sizeOf(line.item);
  const weight = (line.qty ?? 0) * factor * ounces(was);
  const want = (line.qty ?? 0) * factor;
  const rest = restOf(line.item);
  const lead = leadOf(line.item);
  const eggWord = (n: number, size: Size) => `${lead}${size} ${n > 1 ? 'eggs' : 'egg'}`;

  let best: { n: number; size: Size; score: number } | undefined;
  for (const [size, w] of SIZES) {
    const n = Math.round(weight / w);
    if (n < 1) continue;
    const miss = Math.abs(n * w - weight) / weight;
    if (miss > FITS) continue;
    const score = miss + (size === was ? 0 : 0.03);
    if (!best || score < best.score) best = { n, size, score };
  }

  const about = `about ${formatQuantity(want)} ${was} ${want > 1 ? 'eggs' : 'egg'}`;
  if (best) {
    const plain = best.size === was && Math.abs(best.n - want) < 0.02;
    // The plain product keeps the line's own words: "6 eggs" stays "eggs", not "large eggs".
    if (plain) {
      const head = line.item.slice(0, line.item.length - rest.length);
      const noun = head.replace(/\beggs?$/i, best.n > 1 ? 'eggs' : 'egg');
      const eggs = `${best.n} ${noun}`;
      return { text: eggs + rest, eggs, amount: String(best.n), item: noun + rest };
    }
    const noun = eggWord(best.n, best.size);
    const eggs = `${best.n} ${noun}`;
    return { text: eggs + rest, eggs, amount: String(best.n), item: noun + rest, note: about };
  }

  // No whole eggs fit: whole eggs of the same size, plus beaten egg for the rest.
  const whole = Math.floor(want + 1e-9);
  const tbsp = Math.round((want - whole) * TBSP_PER_LARGE * (ounces(was) / 2) * 2) / 2;
  const spoons = `${formatQuantity(tbsp)} ${tbsp > 1 ? 'tablespoons' : 'tablespoon'}`;
  const beaten = tbsp > 0 ? `${spoons} beaten egg` : '';
  const eggs = [whole ? `${whole} ${eggWord(whole, was)}` : '', beaten].filter(Boolean).join(' + ');
  const [amount, item] = whole
    ? [String(whole), [eggWord(whole, was), beaten].filter(Boolean).join(' + ')]
    : [spoons, 'beaten egg'];
  return { text: eggs + rest, eggs, amount, item: item + rest, note: about };
}

function sizeOf(item: string): Size {
  const m = item.match(SIZE_WORD);
  if (!m) return 'large';
  return m[1].toLowerCase().replace(' ', '-') as Size;
}

function ounces(size: Size): number {
  return SIZES.find(([s]) => s === size)![1];
}

/** Words before the size and "eggs", kept as written: "pasture-raised ". */
function leadOf(item: string): string {
  const m = item.match(/\beggs?\b/i)!;
  const lead = item.slice(0, m.index).replace(SIZE_WORD, '').trim();
  return lead ? `${lead} ` : '';
}

/** What follows the egg words: ", room temperature". */
function restOf(item: string): string {
  const m = item.match(/\beggs?\b/i)!;
  return item.slice(m.index! + m[0].length);
}
