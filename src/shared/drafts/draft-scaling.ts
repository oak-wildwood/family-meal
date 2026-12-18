/**
 * Drafts hold plain step text; published recipes hold scaling amounts in braces. A draft
 * opened from a recipe is shown in plain words (so the editor never shows braces), and a
 * draft is linked just before it publishes.
 */
import { Ingredient } from '../recipes/recipe.model';
import { linkRecipe } from '../recipes/scaling/linker';
import { stepText } from '../recipes/scaling/scale-recipe';
import { DraftContent } from './draft.model';

/** The content with every step's braces read as words at the recipe's own size. */
export function plainContent(content: DraftContent): DraftContent {
  const lines = asLines(content);
  const steps = content.steps.map((step) => {
    const text = stepText(step, lines);
    return text === step.text ? step : { ...step, text };
  });
  return steps.every((s, i) => s === content.steps[i]) ? content : { ...content, steps };
}

/** The content with keys on every line and the amounts in its steps in braces. */
export function linkedContent(content: DraftContent): DraftContent {
  const linked = linkRecipe({ ingredients: asLines(content), steps: content.steps });
  return {
    ...content,
    ingredients: content.ingredients.map((line, i) => ({
      ...line,
      key: linked.ingredients[i].key,
    })),
    steps: content.steps.map((step, i) => ({ ...step, text: linked.steps[i].text })),
  };
}

/** A draft's lines as recipe ingredients, for the linker and the scaler. */
export function asLines(content: DraftContent): Ingredient[] {
  return content.ingredients.map((l) => ({
    ...(l.qty != null && { qty: l.qty }),
    ...(l.unit && { unit: l.unit }),
    item: l.item,
    ...(l.key && { key: l.key }),
    ...(l.scale && { scale: l.scale }),
  }));
}
