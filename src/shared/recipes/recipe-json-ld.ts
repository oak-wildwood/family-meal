import { formatIngredient } from './format';
import { Recipe } from './recipe.model';
import { stepText } from './scaling/scale-recipe';

// Kept here too, where the page, cook mode and the household app already import them.
export { formatIngredient, formatQuantity } from './format';

/** 15 → "PT15M", 90 → "PT1H30M". */
export function isoDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `PT${h ? `${h}H` : ''}${m || !h ? `${m}M` : ''}`;
}

/** True for an http(s) URL; anything else is a name, such as "Claude". */
export function isUrl(value: string): boolean {
  return /^https?:\/\//.test(value);
}

/** schema.org wants a URL or a CreativeWork here, so a plain name becomes a named CreativeWork. */
function basedOnJsonLd(basedOn: string): string | Record<string, string> {
  return isUrl(basedOn) ? basedOn : { '@type': 'CreativeWork', name: basedOn };
}

/**
 * schema.org Recipe JSON-LD. Groups are flattened (AnyList wants one string per
 * line), and notes, tags and timers are site-only.
 */
export function toJsonLd(recipe: Recipe, siteOrigin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.name,
    description: recipe.description,
    ...(recipe.image && { image: new URL(recipe.image, siteOrigin).href }),
    recipeYield: `${recipe.servings} servings`,
    prepTime: isoDuration(recipe.prepMinutes),
    cookTime: isoDuration(recipe.cookMinutes),
    totalTime: isoDuration(recipe.totalMinutes),
    ...(recipe.category && { recipeCategory: recipe.category }),
    ...(recipe.basedOn && { isBasedOn: basedOnJsonLd(recipe.basedOn) }),
    recipeIngredient: recipe.ingredients.map(formatIngredient),
    recipeInstructions: recipe.steps.map((step) => ({
      '@type': 'HowToStep',
      ...(step.title && { name: step.title }),
      text: stepText(step, recipe.ingredients),
    })),
  };
}

/**
 * JSON for a <script> element. Every `<` becomes `<` (still valid JSON),
 * so a "</script>" in recipe text can't end the element early.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
