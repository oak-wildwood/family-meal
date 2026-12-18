/**
 * Turns amounts written into step text into scaling amounts, with no AI: "Add 1 tablespoon
 * of the butter" on a 2 tablespoon line becomes "Add {butter*1/2} of the butter".
 *
 * Only a number followed by a measuring unit is touched ("2 tablespoons", "1 1/2 cups",
 * "8 oz"). Times, temperatures, sizes ("1/8 inch", "9x13") and counts with no unit ("2
 * eggs") are never units, so they are never touched. For each amount:
 *
 * - The words after it name an ingredient line with a unit of the same kind (volume, weight
 *   or metric): it becomes that line's amount, `{key}`, or part of it, `{key*1/2}`.
 * - It names a line but asks for more than the line has: left as written and reported as a
 *   mismatch, the way a step drifts when the list is cut down and the steps aren't.
 * - It names no line: it scales on its own, `{1 cup}`, or `{~1 cup}` after "about".
 *
 * Text already in braces is left alone, so running it twice changes nothing.
 */
import { formatQuantity } from '../format';
import { nameWords, words } from '../ingredient-names';
import { Ingredient, Step } from '../recipe.model';
import { knownUnit, unitSpellings } from './measure';
import { parseQuantity } from './step-tokens';

export interface StepFinding {
  /** 0-based step index. */
  step: number;
  /** The amount as the step wrote it: "2 pounds". */
  phrase: string;
  kind: 'linked' | 'own' | 'mismatch';
  /** The ingredient line it names, for linked and mismatch. */
  key?: string;
  /** For a mismatch: the line's own amount, "1 pound". */
  listed?: string;
}

export interface LinkResult {
  /** The lines, each with a key. */
  ingredients: Ingredient[];
  /** The steps with amounts in braces. */
  steps: Step[];
  findings: StepFinding[];
}

export function linkRecipe(recipe: {
  ingredients: readonly Ingredient[];
  steps: readonly Step[];
}): LinkResult {
  const ingredients = assignKeys(recipe.ingredients);
  const findings: StepFinding[] = [];
  const steps = recipe.steps.map((step, index) => {
    const text = linkText(step.text, ingredients, (f) => findings.push({ step: index, ...f }));
    return text === step.text ? step : { ...step, text };
  });
  return { ingredients, steps, findings };
}

/** Steps that ask for more of a line than the list has. Changes nothing. */
export function findMismatches(
  ingredients: readonly Ingredient[],
  steps: readonly Step[],
): StepFinding[] {
  return linkRecipe({ ingredients, steps }).findings.filter((f) => f.kind === 'mismatch');
}

/**
 * Gives every line a key, keeping the ones it has: the name's last word ("butter") when no
 * other line ends that way, else the whole name ("brown-sugar"), numbered when still taken.
 */
export function assignKeys(ingredients: readonly Ingredient[]): Ingredient[] {
  const taken = new Set(ingredients.map((i) => i.key).filter((k): k is string => !!k));
  const names = ingredients.map((i) => nameWords(i.item).map(ascii).filter(Boolean));
  const heads = names.map((n) => n.at(-1) ?? '');
  return ingredients.map((line, i) => {
    if (line.key) return line;
    const head = heads[i];
    const unique = head && heads.filter((h) => h === head).length === 1;
    let key = (unique ? head : names[i].join('-')) || 'line';
    if (!/^[a-z]/.test(key)) key = `line-${key}`;
    let candidate = key;
    for (let n = 2; taken.has(candidate); n++) candidate = `${key}-${n}`;
    taken.add(candidate);
    return { ...line, key: candidate };
  });
}

function ascii(word: string): string {
  return word.normalize('NFD').replace(/[^a-z]/g, '');
}

const QTY = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]|\d*\.\d+|\d+|[½⅓⅔¼¾⅛⅜⅝⅞]`;
const APPROX = String.raw`(?:about|approximately|roughly|around)\s+`;

/** Longest spellings first, so "tablespoons" wins over "tablespoon" and "fl oz" over "oz". */
const UNIT = unitSpellings()
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'))
  .join('|');

const AMOUNT = new RegExp(
  String.raw`(?<![\w/.\-])(${APPROX})?(${QTY})[\s-]*(${UNIT})(?![\w])\.?`,
  'gi',
);

/** Fractions a line is commonly split into. */
const PARTS = [1 / 2, 1 / 3, 2 / 3, 1 / 4, 3 / 4, 1 / 8, 3 / 8, 5 / 8, 7 / 8];
const PART_TEXT = ['1/2', '1/3', '2/3', '1/4', '3/4', '1/8', '3/8', '5/8', '7/8'];

type Found = Omit<StepFinding, 'step'>;

function linkText(text: string, lines: readonly Ingredient[], report: (f: Found) => void): string {
  // Leave existing braces alone: link only the text between them.
  return text
    .split(/(\{[^{}]+\})/)
    .map((piece) => (piece.startsWith('{') ? piece : linkPiece(piece, lines, report)))
    .join('');
}

function linkPiece(text: string, lines: readonly Ingredient[], report: (f: Found) => void): string {
  return text.replace(
    AMOUNT,
    (whole, approx: string | undefined, qtyText: string, unitText: string, at: number) => {
      const qty = parseQuantity(qtyText.replace(/\s+(?=[½⅓⅔¼¾⅛⅜⅝⅞])/, ''));
      const unit = knownUnit(unitText.replace(/\s+/g, ' '));
      if (qty === undefined || !unit || qty <= 0) return whole;
      const phrase = whole.slice(approx?.length ?? 0).replace(/\.$/, '');
      const dot = whole.endsWith('.') && !/\.$/.test(unitText) ? '.' : '';
      const after = text.slice(at + whole.length, at + whole.length + 60);
      // "a 6 qt pot", "a 2-quart saucepan": the size of a pot, not an amount.
      if (VESSEL.test(after)) return whole;

      const line = namedLine(after, unit.def.kind, lines);
      if (line?.key && line.qty !== undefined) {
        const lineUnit = knownUnit(line.unit)!;
        const ratio = (qty * unit.def.size) / (line.qty * lineUnit.def.size);
        if (ratio > 1.03) {
          report({ phrase, kind: 'mismatch', key: line.key, listed: listed(line) });
          return whole;
        }
        report({ phrase, kind: 'linked', key: line.key });
        return `${approx ?? ''}{${line.key}${partOf(ratio)}}${dot}`;
      }

      report({ phrase, kind: 'own' });
      const amount = `${qtyText.trim()} ${unitText.trim().replace(/\.$/, '')}`;
      return `{${approx ? '~' : ''}${amount}}${dot}`;
    },
  );
}

/** "" for the whole line, "*1/2" for a common part, "*0.37" otherwise. */
function partOf(ratio: number): string {
  if (Math.abs(ratio - 1) <= 0.03) return '';
  const i = PARTS.findIndex((p) => Math.abs(p - ratio) < 0.02);
  return i >= 0 ? `*${PART_TEXT[i]}` : `*${Math.round(ratio * 1000) / 1000}`;
}

/** The line the words after an amount name: "of the butter", "brown sugar, packed". */
function namedLine(
  after: string,
  kind: string,
  lines: readonly Ingredient[],
): Ingredient | undefined {
  // Up to the end of the clause or the next amount: "of the butter, then add 1 cup…".
  const near = words(after.split(/[.,;:!?]|\d/)[0])
    .filter((w) => !SKIP.has(w))
    .slice(0, 6);
  let best: { line: Ingredient; at: number; hits: number } | undefined;
  for (const line of lines) {
    const unit = knownUnit(line.unit);
    if (line.qty === undefined || !unit || unit.def.kind !== kind) continue;
    const name = nameWords(line.item);
    if (!name.length) continue;
    // The name's last word ("sugar" in brown sugar) has to be there. The nearest name wins
    // ("1 tablespoon of the butter and the olive oil" is butter); then the most words.
    const at = near.indexOf(name.at(-1)!);
    if (at < 0) continue;
    const hits = name.filter((w) => near.includes(w)).length;
    if (!best || at < best.at || (at === best.at && hits > best.hits)) best = { line, at, hits };
  }
  return best?.line;
}

// The vessel word comes right after the unit, with at most two size or kind words between,
// so "2 cups water to the pot" is still an amount.
const VESSEL =
  /^\s*(?:(?:large|small|medium|big|heavy|heavy-bottomed|deep|shallow|wide|round|square|oval|glass|cast-iron|nonstick|baking|oven-safe|dutch|instant|pressure|slow)\s+){0,2}(?:pot|pan|saucepan|skillet|dutch\s+oven|instant\s+pot|pressure\s+cooker|slow\s+cooker|cooker|dish|casserole|bowl|jar|container|mold|ramekins?)\b/i;

const SKIP = new Set(['of', 'the', 'your', 'more', 'remaining', 'reserved', 'hot', 'warm', 'cold']);

function listed(line: Ingredient): string {
  return [formatQuantity(line.qty!), line.unit].filter(Boolean).join(' ');
}
