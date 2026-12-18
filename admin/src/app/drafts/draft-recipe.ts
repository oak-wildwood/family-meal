import { photoUrl } from '@shared/recipes/recipe-store';
import { Ingredient, Recipe, Step, Vessel } from '@shared/recipes/recipe.model';
import { Draft } from '@shared/drafts/draft.model';

/**
 * A draft as the recipe it would publish, for the preview. It trims and drops the same
 * things `publish_draft` (supabase/migrations) does, so the preview shows the page the
 * database will write. A gap the owner hasn't filled yet shows as 0; Publish stays off
 * until it is filled, so a 0 never reaches a real page.
 */
export function draftToRecipe(draft: Draft, slug: string, supabaseUrl: string): Recipe {
  const c = draft.content;
  const text = (v: string | null | undefined) => (v ?? '').trim();
  const ingredients = c.ingredients.map((line): Ingredient => ({
    ...(line.qty != null && { qty: line.qty }),
    ...(text(line.unit) && { unit: text(line.unit) }),
    item: text(line.item),
    ...(text(line.group) && { group: text(line.group) }),
    ...(line.key && { key: line.key }),
    ...(line.scale && line.scale !== 'linear' && { scale: line.scale }),
  }));
  const steps = c.steps.map((step): Step => ({
    text: text(step.text),
    ...(text(step.title) && { title: text(step.title) }),
    ...(step.timerMinutes != null && { timerMinutes: step.timerMinutes }),
  }));
  const vessel = draftVessel(c.vessel);
  return {
    slug,
    name: text(c.name),
    description: text(c.description),
    servings: c.servings ?? 0,
    prepMinutes: c.prepMinutes ?? 0,
    cookMinutes: c.cookMinutes ?? 0,
    totalMinutes: c.totalMinutes ?? 0,
    ...(text(c.category) && { category: text(c.category) }),
    tags: c.tags,
    ingredients,
    steps,
    ...(c.imagePath && { image: photoUrl(supabaseUrl, c.imagePath) }),
    ...(draft.basedOn && { basedOn: draft.basedOn }),
    ...(c.notes.length > 0 && { notes: c.notes }),
    ...(vessel && { vessel }),
  };
}

/** As `draft_vessel` in the database: a pan with a blank size, or an unknown kind, is none. */
function draftVessel(v: Vessel | null | undefined): Vessel | undefined {
  if (v?.kind === 'pan') {
    const size = (v.size ?? '').trim();
    return size ? { kind: 'pan', size } : undefined;
  }
  if (v?.kind === 'pressure-cooker' && typeof v.quarts === 'number') return v;
  return undefined;
}
