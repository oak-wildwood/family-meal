import { Ingredient, Step } from '@shared/recipes/recipe.model';
import { stepIngredients } from './step-ingredients';

const items = (ingredients: Ingredient[], text: string) =>
  stepIngredients(ingredients, [{ text } satisfies Step])[0].map((i) => i.item);

describe('stepIngredients', () => {
  it('matches the name before the comma, plurals included', () => {
    const ing = [
      { item: 'pecans, chopped' },
      { item: 'large egg' },
      { item: 'brown sugar, packed' },
    ];
    expect(items(ing, 'Whisk the eggs and brown sugar, then add the pecans.')).toEqual([
      'pecans, chopped',
      'large egg',
      'brown sugar, packed',
    ]);
  });

  it('matches a distinctive word of a longer name', () => {
    const ing = [{ item: 'all-purpose flour' }, { item: 'vanilla extract' }];
    expect(items(ing, 'Stir in the vanilla, then fold in the flour.')).toEqual([
      'all-purpose flour',
      'vanilla extract',
    ]);
  });

  it('lets a whole name claim a shared word before a shorter name can', () => {
    const ing = [{ item: 'onion, chopped' }, { item: 'green onion, sliced' }];
    expect(items(ing, 'Garnish with the green onion.')).toEqual(['green onion, sliced']);
    expect(items(ing, 'Cook the onion, then add the green onion.')).toEqual([
      'onion, chopped',
      'green onion, sliced',
    ]);
  });

  it('skips a shared word unless it ends exactly one name', () => {
    const ing = [
      { item: 'clam juice' },
      { item: 'chopped razor clams' },
      { item: 'green bell pepper' },
      { item: 'black pepper' },
    ];
    expect(items(ing, 'Stir in the clams with their juice.')).toEqual(['chopped razor clams']);
    expect(items(ing, 'Season with pepper.')).toEqual([]);
  });

  it('ignores prep words, text after "for", common words and negated words', () => {
    const ing = [
      { item: 'fresh thyme leaves' },
      { item: 'kosher salt for pasta water' },
      { item: 'linguine' },
    ];
    expect(items(ing, 'Boil the pasta water. Do not salt it yet.')).toEqual([]);
    expect(items(ing, "Add the fresh linguine. Don't salt it.")).toEqual(['linguine']);
    expect(items(ing, 'Add the thyme and the kosher salt.')).toEqual([
      'fresh thyme leaves',
      'kosher salt for pasta water',
    ]);
  });

  it('lists every line of a name that appears in more than one group', () => {
    const ing = [
      { qty: 4, unit: 'tablespoons', item: 'butter, melted', group: 'For the crust' },
      { item: 'sugar' },
      { qty: 0.5, unit: 'cup', item: 'butter, softened', group: 'For the filling' },
    ];
    expect(items(ing, 'Cream the butter and sugar.')).toEqual([
      'butter, melted',
      'sugar',
      'butter, softened',
    ]);
  });

  it('returns one list per step, in ingredient order', () => {
    const ing = [{ item: 'rice' }, { item: 'butter' }];
    const steps = [{ text: 'Melt the butter, then toast the rice.' }, { text: 'Serve.' }];
    expect(stepIngredients(ing, steps).map((l) => l.map((i) => i.item))).toEqual([
      ['rice', 'butter'],
      [],
    ]);
  });
});
