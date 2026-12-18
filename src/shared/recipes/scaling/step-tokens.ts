/**
 * Amounts in step text. A step stores "Add {butter*1/2} of the butter" or "Ladle in {~1 cup}
 * of broth"; everything outside braces is shown as written and never scales.
 *
 * - `{key}`: the amount of the ingredient line with that key.
 * - `{key*1/2}`: part of it, for a line used in two places ("divided").
 * - `{1 cup}`: an amount of the step's own that scales with the recipe.
 * - `{~1 cup}`: the same, shown as "about 1 cup".
 *
 * Braces that aren't one of these are left as they are, braces included.
 */

export type StepToken =
  | { kind: 'line'; key: string; part: number }
  | { kind: 'own'; qty: number; unit?: string; approx: boolean };

export type StepChunk = string | StepToken;

const TOKEN = /\{([^{}]+)\}/g;
const LINE = /^([a-z][a-z0-9-]*)(?:\s*\*\s*(\S+))?$/;

export function parseStep(text: string): StepChunk[] {
  const out: StepChunk[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const token = readToken(m[1]);
    if (!token) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(token);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function readToken(body: string): StepToken | undefined {
  const inner = body.trim();
  const line = inner.match(LINE);
  if (line) {
    const part = line[2] === undefined ? 1 : parseQuantity(line[2]);
    return part && part > 0 ? { kind: 'line', key: line[1], part } : undefined;
  }
  const approx = inner.startsWith('~');
  const amount = readAmount(approx ? inner.slice(1).trim() : inner);
  return amount && { kind: 'own', ...amount, approx };
}

const VULGAR: Record<string, number> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};

/** A number a cook writes, then the rest as its unit: "1 1/2 cups" → 1.5, "cups". */
export function readAmount(text: string): { qty: number; unit?: string } | undefined {
  const m = text.match(
    /^(\d+\s+\d+\/\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]|\d+\/\d+|\d*\.?\d+|[½⅓⅔¼¾⅛⅜⅝⅞])\s*(.*)$/,
  );
  if (!m) return undefined;
  const qty = parseQuantity(m[1]);
  if (qty === undefined) return undefined;
  const unit = m[2].trim();
  return unit ? { qty, unit } : { qty };
}

/** "1 1/2", "3/4", "1½", "0.5", "½" → a number; undefined for anything else. */
export function parseQuantity(text: string): number | undefined {
  const s = text.trim();
  let m = s.match(/^(\d+)\s*([½⅓⅔¼¾⅛⅜⅝⅞])$/);
  if (m) return Number(m[1]) + VULGAR[m[2]];
  if (VULGAR[s] !== undefined) return VULGAR[s];
  m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (m) return Number(m[3]) ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : undefined;
  return /^\d*\.?\d+$/.test(s) ? Number(s) : undefined;
}
