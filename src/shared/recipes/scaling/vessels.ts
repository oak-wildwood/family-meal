/**
 * Pans scale by area, not by the recipe's factor, and pressure cookers have a fill line.
 * These turn a recipe's vessel and a scale into one short note for the cook.
 */
import { formatQuantity } from '../recipe-json-ld';
import { Vessel } from '../recipe.model';

type Shape = 'rect' | 'round' | 'loaf';

interface Pan {
  name: string;
  shape: Shape;
  /** Square inches. */
  area: number;
}

const rect = (w: number, h: number): Pan => ({ name: `${w}x${h} pan`, shape: 'rect', area: w * h });
const round = (d: number): Pan => ({
  name: `${d} inch round pan`,
  shape: 'round',
  area: Math.PI * (d / 2) ** 2,
});
const loaf = (w: number, h: number): Pan => ({
  name: `${w}x${h} loaf pan`,
  shape: 'loaf',
  area: w * h,
});

/** Pans most kitchens have. */
export const STANDARD_PANS: readonly Pan[] = [
  rect(8, 8),
  rect(9, 9),
  rect(11, 7),
  rect(9, 13),
  rect(10, 15),
  { name: 'half sheet pan', shape: 'rect', area: 13 * 18 },
  round(8),
  round(9),
  round(10),
  loaf(8.5, 4.5),
  loaf(9, 5),
];

/** Within this much of the scaled area, a pan is a fit. */
const FITS = 0.2;

/** "9x13", "9x12x2", "8 inch round", "9x5 loaf", "half sheet"; undefined when unreadable. */
export function readPan(size: string): Pan | undefined {
  const s = size.toLowerCase();
  if (/half[- ]sheet/.test(s)) return STANDARD_PANS.find((p) => p.name === 'half sheet pan');
  const dims = s.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)/);
  if (dims) {
    const [w, h] = [Number(dims[1]), Number(dims[2])];
    return /loaf/.test(s) ? loaf(w, h) : rect(w, h);
  }
  const d = s.match(/(\d+(?:\.\d+)?)\s*(?:-?\s*inch|in\.?|")?\s*round/);
  if (d) return round(Number(d[1]));
  return undefined;
}

/** The note for a pan recipe at `factor`, or undefined at 1x or for an unreadable size. */
export function panNote(size: string, factor: number): string | undefined {
  if (factor === 1) return undefined;
  const pan = readPan(size);
  if (!pan) return undefined;
  const want = pan.area * factor;

  const fits = STANDARD_PANS.filter((p) => p.shape === pan.shape)
    .map((p) => ({ p, miss: Math.abs(Math.log(p.area / want)) }))
    .sort((a, b) => a.miss - b.miss);
  const best = fits[0];
  const several = Number.isInteger(factor) && factor > 1 ? `${factor} ${size} pans` : undefined;

  if (best && best.miss <= Math.log(1 + FITS)) {
    const depth = depthNote(want / best.p.area);
    const use = `Use ${article(best.p.name)} ${best.p.name}${depth}`;
    return several ? `${use}, or ${several}.` : `${use}.`;
  }
  if (several) return `Use ${several}.`;
  return `Use pans with about ${Math.round(want)} square inches in all, and check doneness early.`;
}

function depthNote(ratio: number): string {
  if (ratio > 1.05) return ' (a little thicker, so bake a bit longer)';
  if (ratio < 0.95) return ' (a little thinner, so check it early)';
  return '';
}

function article(word: string): string {
  return /^(8|11|18|a|e|i|o|u)/i.test(word) ? 'an' : 'a';
}

/** Pot sizes offered for pressure-cooker recipes, in quarts. */
export const POT_SIZES = [3, 6, 8] as const;

/**
 * The note for a pressure-cooker recipe made in `quarts` (the pot it's cooked in) at
 * `factor` of the recipe's own pot. Undefined when nothing needs saying.
 */
export function potNote(
  vessel: Extract<Vessel, { kind: 'pressure-cooker' }>,
  factor: number,
  quarts?: number,
): string | undefined {
  if (factor === 1) return undefined;
  const pot = quarts ?? vessel.quarts;
  const fill = (vessel.quarts * factor) / pot;
  const notes: string[] = [];
  if (fill > 1.05) {
    const bigger = POT_SIZES.find((q) => q >= vessel.quarts * factor * 0.95);
    notes.push(
      bigger
        ? `This may pass the max fill line of a ${qt(pot)} pot. Use a ${qt(bigger)} pot.`
        : `This is too much for one ${qt(pot)} pot. Cook it in batches.`,
    );
  }
  notes.push(
    factor > 1
      ? 'Pressure time stays the same; a fuller pot takes longer to come to pressure.'
      : `Pressure time stays the same. Keep at least the minimum liquid your ${qt(pot)} pot needs.`,
  );
  return notes.join(' ');
}

function qt(q: number): string {
  return `${formatQuantity(q)} qt`;
}
