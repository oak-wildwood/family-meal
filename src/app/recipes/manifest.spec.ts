import { readFileSync, readdirSync } from 'node:fs';
import manifest from '../../../public/recipes/index.json';
import { Recipe, RecipeSummary } from '@shared/recipes/recipe.model';

/**
 * The manifest must match the recipe files it is generated from. Pages now
 * render from the database (ADR 0002); the files feed supabase/seed.sql.
 */

// Vitest runs from the workspace root.
const DIR = 'public/recipes';

const recipes = readdirSync(DIR)
  .filter((name) => name.endsWith('.json') && name !== 'index.json')
  .map((name) => ({
    file: name.replace(/\.json$/, ''),
    recipe: JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8')) as Recipe,
  }));

const rows = manifest as RecipeSummary[];

describe('recipe manifest', () => {
  it('lists exactly the recipe files', () => {
    expect(rows.map((r) => r.slug).sort()).toEqual(recipes.map((r) => r.file).sort());
  });

  it('matches each file (run `npm run recipe:index` if this fails)', () => {
    for (const { file, recipe } of recipes) {
      expect(recipe.slug).toBe(file);
      expect(rows.find((r) => r.slug === file)).toEqual({
        slug: recipe.slug,
        name: recipe.name,
        tags: recipe.tags,
        totalMinutes: recipe.totalMinutes,
        ingredients: recipe.ingredients.map((i) => i.item),
      });
    }
  });
});
