/**
 * Quantities and ingredient lines as text. A leaf module: the JSON-LD and the scaling engine
 * both build on it, and it imports neither.
 */
import { Ingredient } from './recipe.model';

/** Fractions a cook would write, as [numerator, denominator]. */
const FRACTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, 8],
  [1, 4],
  [1, 3],
  [3, 8],
  [1, 2],
  [5, 8],
  [2, 3],
  [3, 4],
  [7, 8],
];

/** Close enough to count as that fraction: 0.33 and 0.333 both mean 1/3. */
const TOLERANCE = 0.02;

/**
 * 1.5 → "1 1/2", 0.33 → "1/3", 2 → "2". A value no common fraction is near
 * (0.1) falls back to a rounded decimal rather than inventing a fraction.
 */
export function formatQuantity(qty: number): string {
  let whole = Math.floor(qty);
  const rest = qty - whole;
  if (rest < TOLERANCE) return String(whole);
  if (1 - rest < TOLERANCE) return String(whole + 1);
  const match = FRACTIONS.find(([n, d]) => Math.abs(rest - n / d) < TOLERANCE);
  if (!match) return String(Math.round(qty * 100) / 100);
  const fraction = `${match[0]}/${match[1]}`;
  return whole === 0 ? fraction : `${whole} ${fraction}`;
}

/** Quantity first, the order AnyList parses: "1 1/2 cups brown lentils, rinsed". */
export function formatIngredient(ingredient: Ingredient): string {
  const qty = ingredient.qty === undefined ? undefined : formatQuantity(ingredient.qty);
  return [qty, ingredient.unit, ingredient.item].filter(Boolean).join(' ');
}
