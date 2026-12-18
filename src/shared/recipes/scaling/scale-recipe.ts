/**
 * Scales a whole recipe: ingredient lines, the amounts in its steps, the serving count, and
 * one short list of notes (pan, pot, times, seasoning). Pure, so the site, cook mode and the
 * household app can all call it.
 *
 * The recipe itself is never changed, and its JSON-LD always uses the recipe at 1x.
 */
import { formatIngredient, formatQuantity } from '../format';
import { Ingredient, Recipe, ScaleRule, Step } from '../recipe.model';
import { isEggLine, ScaledEggs, scaleEggs } from './eggs';
import { formatMeasured, measure, plural, singular } from './measure';
import { parseQuantity, parseStep, StepToken } from './step-tokens';
import { panNote, potNote, POT_SIZES } from './vessels';

/** The sizes offered for every recipe. */
export const SCALE_PRESETS = [
  { label: '1/2', factor: 1 / 2 },
  { label: '2/3', factor: 2 / 3 },
  { label: '1x', factor: 1 },
  { label: '2x', factor: 2 },
  { label: '3x', factor: 3 },
  { label: '4x', factor: 4 },
] as const;

export { POT_SIZES };

/**
 * How big to make it: a factor of the recipe (0.5, 2), or, for a pressure-cooker recipe,
 * the pot to make it in (`{ quarts: 3 }`).
 */
export type ScaleChoice = number | { factor: number } | { quarts: number };

export interface ScaledIngredient {
  /** The line as written in the recipe. */
  line: Ingredient;
  /** The line to show: "1/4 cup + 2 tablespoons brown sugar, packed". */
  text: string;
  /**
   * `text` split the way the page sets it, the amount in bold: "1/4 cup + 2 tablespoons"
   * and "brown sugar, packed". No amount for "Salt, to taste".
   */
  amount?: string;
  item: string;
  /** False at 1x and for lines that don't scale. */
  changed: boolean;
  /** Why it isn't the plain product: "rounded from 1 1/3", "about 1 1/3 large eggs". */
  note?: string;
}

/** A piece of a step: text as written, or an amount that may have changed. */
export type StepPart = string | { amount: string; changed: boolean };

export interface ScaledStep {
  step: Step;
  parts: StepPart[];
  /** The parts joined: what to show when you don't need to mark the amounts. */
  text: string;
}

export interface ScaledRecipe {
  factor: number;
  /** Serves this many, rounded to a half. */
  servings: number;
  /** True when `servings` was rounded ("Serves about 2 1/2"). */
  servingsApprox: boolean;
  ingredients: ScaledIngredient[];
  steps: ScaledStep[];
  /** Short notes to show once above the steps; empty at 1x. */
  notes: string[];
}

/**
 * A scale as a link carries it (`?scale=`): "2/3", "2", or "3qt" for a pot size. Anything
 * else, and 1, mean the recipe as written.
 */
export function parseScale(text: string | null | undefined): ScaleChoice {
  const s = (text ?? '').trim().toLowerCase();
  const pot = s.match(/^(\d+(?:\.\d+)?)\s*qt$/);
  if (pot) return { quarts: Number(pot[1]) };
  const n = parseQuantity(s.replace(/(\d)-(\d)/, '$1 $2'));
  return n !== undefined && n > 0 && n <= 12 ? n : 1;
}

/** The other way: 2/3 → "2/3", { quarts: 3 } → "3qt", 1 → "". */
/**
 * A value as a choice: a positive number, `{factor}` or `{quarts}`; anything else is 1. For
 * values that come from outside the type system, such as an input the router writes to.
 */
export function asChoice(value: unknown): ScaleChoice {
  const ok = (n: unknown): n is number => typeof n === 'number' && n > 0 && Number.isFinite(n);
  if (ok(value)) return value;
  if (typeof value === 'object' && value !== null) {
    if ('factor' in value && ok(value.factor)) return { factor: value.factor };
    if ('quarts' in value && ok(value.quarts)) return { quarts: value.quarts };
  }
  return 1;
}

export function scaleParam(choice: ScaleChoice): string {
  if (typeof choice === 'object' && 'quarts' in choice) return `${choice.quarts}qt`;
  const f = typeof choice === 'number' ? choice : choice.factor;
  return f === 1 ? '' : formatQuantity(f).replace(' ', '-');
}

/** The factor a choice means for this recipe. A pot size on a recipe with no pot means 1x. */
export function scaleFactor(recipe: Pick<Recipe, 'vessel'>, choice: ScaleChoice): number {
  if (typeof choice === 'number') return choice;
  if ('factor' in choice) return choice.factor;
  const v = recipe.vessel;
  return v?.kind === 'pressure-cooker' ? choice.quarts / v.quarts : 1;
}

export function scaleRecipe(recipe: Recipe, choice: ScaleChoice = 1): ScaledRecipe {
  const factor = scaleFactor(recipe, choice);
  const servingsExact = recipe.servings * factor;
  const servings = Math.max(Math.round(servingsExact * 2) / 2, 1 / 2);
  const quarts = typeof choice === 'object' && 'quarts' in choice ? choice.quarts : undefined;

  return {
    factor,
    servings,
    servingsApprox: Math.abs(servings - servingsExact) > 0.01,
    ingredients: recipe.ingredients.map((line) => scaleIngredient(line, factor)),
    steps: recipe.steps.map((step) => scaleStep(step, recipe.ingredients, factor)),
    notes: notesFor(recipe, factor, quarts),
  };
}

/** A step's text at the recipe's own size, braces resolved. For the page and the JSON-LD. */
export function stepText(step: Step, ingredients: readonly Ingredient[]): string {
  return scaleStep(step, ingredients, 1).text;
}

/** Things nobody cuts into parts: counted with no unit, they scale as whole counts. */
const WHOLE_ITEMS =
  /\b(bay lea(f|ves)|sprigs?|cinnamon sticks?|star anise|cloves?|garlic cloves?|chil(e|i)s? de arbol)\b/i;

/** The line's rule: its own, or `whole` for a bay leaf or a sprig, else `linear`. */
export function ruleOf(line: Ingredient): ScaleRule {
  if (line.scale) return line.scale;
  return !line.unit && WHOLE_ITEMS.test(line.item.split(/,|\(/)[0]) ? 'whole' : 'linear';
}

export function scaleIngredient(line: Ingredient, factor: number): ScaledIngredient {
  if (factor === 1 || line.qty === undefined || ruleOf(line) === 'fixed') {
    const qty = line.qty === undefined ? undefined : formatQuantity(line.qty);
    const amount = [qty, line.unit].filter(Boolean).join(' ') || undefined;
    return {
      line,
      text: formatIngredient(line),
      ...(amount && { amount }),
      item: line.item,
      changed: false,
    };
  }
  const a = amountOf({ ...line, qty: line.qty }, 1, factor);
  const [amount, item] = a.eggs
    ? [a.eggs.amount, a.eggs.item]
    : [a.amount, line.unit ? line.item : agreeItem(line.item, a.count)];
  const text = a.eggs ? a.eggs.text : `${amount} ${item}`;
  return { line, text, amount, item, changed: true, ...(a.note && { note: a.note }) };
}

interface LineAmount {
  /** "1/4 cup + 2 tablespoons", "1 1/2", "1 jumbo egg". */
  amount: string;
  /** The leading count, for agreeing the item's noun. */
  count: number;
  changed: boolean;
  note?: string;
  eggs?: ScaledEggs;
}

/**
 * `part` of a line at `factor`, rounded the way the list rounds it, so a step's `{key}`
 * always reads the same amount as the list. An egg line's amount is its eggs ("1 jumbo
 * egg"), since the size can change.
 */
function amountOf(line: Ingredient & { qty: number }, part: number, factor: number): LineAmount {
  const rule = ruleOf(line);
  if (isEggLine(line) && rule === 'linear') {
    const eggs = scaleEggs({ ...line, qty: line.qty * part }, factor);
    return { amount: eggs.eggs, count: 0, changed: factor !== 1, note: eggs.note, eggs };
  }
  if (factor === 1 || rule === 'fixed') {
    const measured = measure(line.qty * part, line.unit, true);
    return { amount: formatMeasured(measured), count: measured.pieces[0].qty, changed: false };
  }
  const { qty, note } = applyRule(line.qty * part * factor, rule);
  const measured = measure(qty, line.unit, rule === 'whole');
  return { amount: formatMeasured(measured), count: measured.pieces[0].qty, changed: true, note };
}

function applyRule(qty: number, rule: ScaleRule): { qty: number; note?: string } {
  if (rule === 'whole') {
    const whole = Math.max(Math.round(qty), 1);
    return Math.abs(whole - qty) < 0.02
      ? { qty: whole }
      : { qty: whole, note: `rounded from ${formatQuantity(qty)}` };
  }
  if (typeof rule === 'object' && qty < rule.min) {
    return { qty: rule.min, note: 'kept at the minimum' };
  }
  return { qty };
}

/** "medium carrot" for 1, "medium carrots" for 2: the last word before any comma. */
function agreeItem(item: string, qty: number): string {
  const m = item.match(/^([^,(]*?)([A-Za-z]+)(\s*(?:[,(].*)?)$/s);
  if (!m) return item;
  const word = qty > 1 ? plural(m[2]) : singular(m[2]);
  return m[1] + word + m[3];
}

function scaleStep(step: Step, ingredients: readonly Ingredient[], factor: number): ScaledStep {
  const parts = parseStep(step.text).map((chunk) =>
    typeof chunk === 'string' ? chunk : amountFor(chunk, ingredients, factor),
  );
  const text = parts.map((p) => (typeof p === 'string' ? p : p.amount)).join('');
  return { step, parts, text };
}

function amountFor(token: StepToken, ingredients: readonly Ingredient[], factor: number): StepPart {
  if (token.kind === 'own') {
    const measured = measure(token.qty * factor, token.unit, factor === 1);
    const amount = formatMeasured(measured);
    return { amount: token.approx ? `about ${amount}` : amount, changed: factor !== 1 };
  }

  const line = ingredients.find((i) => i.key === token.key);
  // A key with no line, or a line with no amount: show the braces as written, so the
  // slip is visible rather than silently dropped.
  if (!line || line.qty === undefined) return { amount: `{${token.key}}`, changed: false };
  const { amount, changed } = amountOf({ ...line, qty: line.qty }, token.part, factor);
  return { amount, changed };
}

function notesFor(recipe: Recipe, factor: number, quarts: number | undefined): string[] {
  if (factor === 1) return [];
  const notes: string[] = [];
  const v = recipe.vessel;
  if (v?.kind === 'pan') {
    const pan = panNote(v.size, factor);
    if (pan) notes.push(pan);
  }
  if (v?.kind === 'pressure-cooker') {
    const pot = potNote(v, factor, quarts);
    if (pot) notes.push(pot);
  } else {
    notes.push(
      factor < 1
        ? 'Times are for the full recipe. Check doneness early.'
        : 'Times are for the original size. Check doneness, and allow longer for a bigger batch.',
    );
  }
  notes.push('Taste and adjust the salt and spices.');
  return notes;
}
