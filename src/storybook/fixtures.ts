import type { Recipe } from '@shared/recipes/recipe.model';
import type { RecipeSummaryRow } from '@shared/recipes/recipe-store';

/*
 * Invented recipes for stories only (AGENTS.md: fixtures use invented data). Never copy a
 * real recipe, a note or anything about the household in here: Chromatic publishes these.
 */

export const lentilSoup: Recipe = {
  slug: 'weeknight-lentil-soup',
  name: 'Weeknight Lentil Soup',
  description: 'A thick lentil and vegetable soup with cumin and lemon.',
  servings: 4,
  prepMinutes: 15,
  cookMinutes: 35,
  totalMinutes: 50,
  category: 'Soup',
  tags: ['soup', 'vegetarian'],
  ingredients: [
    { qty: 1, unit: 'tablespoon', item: 'olive oil' },
    { qty: 1, item: 'yellow onion, diced' },
    { qty: 2, item: 'carrots, peeled and diced' },
    { qty: 3, unit: 'cloves', item: 'garlic, minced' },
    { qty: 1, unit: 'teaspoon', item: 'ground cumin' },
    { qty: 1.5, unit: 'cups', item: 'brown lentils, rinsed' },
    { qty: 6, unit: 'cups', item: 'vegetable broth' },
    { qty: 1, unit: 'can (14 oz)', item: 'diced tomatoes' },
    { qty: 0.5, item: 'lemon, juiced' },
    { item: 'Salt and black pepper, to taste' },
  ],
  steps: [
    {
      text: 'Heat the olive oil in a large pot over medium heat. Cook the onion and carrots until soft, 6 to 8 minutes.',
      timerMinutes: 8,
    },
    {
      text: 'Stir in the garlic and cumin and cook until fragrant, about 1 minute.',
      timerMinutes: 1,
    },
    {
      text: 'Add the lentils, broth and tomatoes. Bring to a boil, then simmer until the lentils are tender, about 25 minutes.',
      timerMinutes: 25,
    },
    { text: 'Stir in the lemon juice and season with salt and pepper.' },
  ],
  basedOn: 'Claude',
  notes: ['Thickens as it sits; loosen leftovers with a splash of broth.'],
};

/** The lentil soup with amounts in its steps, as published recipes have them. */
export const lentilSoupLinked: Recipe = {
  ...lentilSoup,
  ingredients: lentilSoup.ingredients.map((line, i) => ({
    ...line,
    key: [
      'oil',
      'onion',
      'carrot',
      'garlic',
      'cumin',
      'lentil',
      'broth',
      'tomato',
      'lemon',
      'salt',
    ][i],
  })),
  steps: [
    {
      text: 'Heat {oil} of olive oil in a large pot over medium heat. Cook the onion and carrots until soft, 6 to 8 minutes.',
      timerMinutes: 8,
    },
    {
      text: 'Stir in the garlic and {cumin} of cumin and cook until fragrant, about 1 minute.',
      timerMinutes: 1,
    },
    {
      text: 'Add the lentils, {broth} of broth and the tomatoes. Bring to a boil, then simmer until the lentils are tender, about 25 minutes.',
      timerMinutes: 25,
    },
    { text: 'Stir in the lemon juice and season with salt and pepper.' },
  ],
};

/** Ingredient groups and step titles, which most recipes don't have. */
export const grainBowl: Recipe = {
  slug: 'roasted-vegetable-grain-bowl',
  name: 'Roasted Vegetable Grain Bowl with Tahini Dressing',
  description: 'Farro with roasted sweet potato and broccoli under a lemony tahini dressing.',
  servings: 2,
  prepMinutes: 20,
  cookMinutes: 30,
  totalMinutes: 50,
  category: 'Main',
  tags: ['bowl', 'vegetarian', 'make-ahead'],
  ingredients: [
    { qty: 1, unit: 'cup', item: 'farro', group: 'For the bowl' },
    { qty: 1, item: 'medium sweet potato, cubed', group: 'For the bowl' },
    { qty: 2, unit: 'cups', item: 'broccoli florets', group: 'For the bowl' },
    { qty: 2, unit: 'tablespoons', item: 'olive oil', group: 'For the bowl' },
    { qty: 0.25, unit: 'cup', item: 'tahini', group: 'For the dressing' },
    { qty: 2, unit: 'tablespoons', item: 'lemon juice', group: 'For the dressing' },
    { qty: 0.333, unit: 'cup', item: 'warm water', group: 'For the dressing' },
    { item: 'Salt, to taste', group: 'For the dressing' },
  ],
  steps: [
    {
      title: 'Cook the farro',
      text: 'Simmer the farro in salted water until chewy-tender, about 25 minutes, then drain.',
      timerMinutes: 25,
    },
    {
      title: 'Roast the vegetables',
      text: 'Toss the sweet potato and broccoli with the oil and salt. Roast at 425°F until browned, 25 to 30 minutes.',
      timerMinutes: 30,
    },
    {
      title: 'Make the dressing',
      text: 'Whisk the tahini, lemon juice and water until smooth and pourable. Season with salt.',
    },
    {
      title: 'Assemble',
      text: 'Divide the farro and vegetables between bowls and drizzle with dressing.',
    },
  ],
};

/** The fewest fields a recipe can have: no category, tags, notes or source. */
export const toast: Recipe = {
  slug: 'garlic-toast',
  name: 'Garlic Toast',
  description: 'Crisp bread rubbed with garlic and olive oil.',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 5,
  totalMinutes: 10,
  tags: [],
  ingredients: [
    { qty: 4, item: 'slices crusty bread' },
    { qty: 1, unit: 'clove', item: 'garlic, halved' },
    { qty: 2, unit: 'tablespoons', item: 'olive oil' },
  ],
  steps: [
    { text: 'Toast the bread until golden.' },
    { text: 'Rub each slice with the cut garlic and drizzle with oil.' },
  ],
};

/** What Home's list request returns, as database rows. */
export const summaryRows: RecipeSummaryRow[] = [lentilSoup, grainBowl, toast].map((r) => ({
  slug: r.slug,
  name: r.name,
  tags: r.tags,
  total_minutes: r.totalMinutes,
  recipe_ingredients: r.ingredients.map((line, i) => ({ position: i + 1, item: line.item })),
}));
