import { Recipe } from '../recipe.model';
import { toJsonLd } from '../recipe-json-ld';
import {
  asChoice,
  parseScale,
  scaleFactor,
  scaleParam,
  scaleRecipe,
  stepText,
} from './scale-recipe';

/** Invented, like every fixture here. */
const bars: Recipe = {
  slug: 'test-bars',
  name: 'Test bars',
  description: 'A pan of bars for tests.',
  servings: 12,
  prepMinutes: 15,
  cookMinutes: 30,
  totalMinutes: 45,
  tags: [],
  vessel: { kind: 'pan', size: '9x13' },
  ingredients: [
    { key: 'butter', qty: 0.75, unit: 'cup', item: 'butter, melted, divided' },
    { key: 'sugar', qty: 1.5, unit: 'cups', item: 'brown sugar, packed' },
    { key: 'eggs', qty: 2, item: 'large eggs' },
    { key: 'salt', qty: 1, unit: 'tablespoon', item: 'kosher salt for the water', scale: 'fixed' },
    { key: 'bay', qty: 1, item: 'bay leaf', scale: 'whole' },
    { qty: 1, item: 'medium carrot, finely diced' },
    { item: 'Flaky salt, to taste' },
  ],
  steps: [
    { text: 'Heat the oven to 350°F and line a 9x13 pan.' },
    { text: 'Melt {butter*2/3} of the butter, then stir in {sugar} sugar.' },
    { text: 'Brush the top with the remaining {butter*1/3} and add {~1 cup} of water.' },
    { text: 'Salt the water with {salt} and stir for 30 seconds. {notakey} stays.' },
  ],
};

describe('scaleRecipe', () => {
  it('leaves everything as written at 1x', () => {
    const r = scaleRecipe(bars);
    expect(r.ingredients.map((i) => i.text)).toEqual(
      toJsonLd(bars, 'https://x.test')['recipeIngredient'],
    );
    expect(r.ingredients.every((i) => !i.changed)).toBe(true);
    expect(r.steps[1].text).toBe('Melt 1/2 cup of the butter, then stir in 1 1/2 cups sugar.');
    expect(r.steps[2].text).toBe(
      'Brush the top with the remaining 1/4 cup and add about 1 cup of water.',
    );
    expect(r.notes).toEqual([]);
    expect(r.servings).toBe(12);
  });

  it('scales lines, step amounts and servings at 2/3', () => {
    const r = scaleRecipe(bars, 2 / 3);
    expect(r.ingredients.map((i) => i.text)).toEqual([
      '1/2 cup butter, melted, divided',
      '1 cup brown sugar, packed',
      '1 jumbo egg',
      '1 tablespoon kosher salt for the water',
      '1 bay leaf',
      '3/4 medium carrot, finely diced',
      'Flaky salt, to taste',
    ]);
    expect(r.ingredients[2].note).toBe('about 1 1/3 large eggs');
    expect(r.ingredients[3].changed).toBe(false);
    expect(r.ingredients[4].note).toBe('rounded from 2/3');
    expect(r.steps[0].text).toBe('Heat the oven to 350°F and line a 9x13 pan.');
    expect(r.steps[1].text).toBe('Melt 1/3 cup of the butter, then stir in 1 cup sugar.');
    expect(r.steps[2].text).toBe(
      'Brush the top with the remaining 2 tablespoons + 2 teaspoons and add about 2/3 cup of water.',
    );
    expect(r.steps[3].text).toBe(
      'Salt the water with 1 tablespoon and stir for 30 seconds. {notakey} stays.',
    );
    expect(r.servings).toBe(8);
    expect(r.servingsApprox).toBe(false);
  });

  it('reads whole and egg lines in steps the way the list does', () => {
    const withSteps = { ...bars, steps: [{ text: 'Add {bay} bay leaf and whisk in {eggs}.' }] };
    expect(scaleRecipe(withSteps).steps[0].text).toBe('Add 1 bay leaf and whisk in 2 large eggs.');
    const r = scaleRecipe(withSteps, 2 / 3);
    expect(r.ingredients[2].text).toBe('1 jumbo egg');
    expect(r.ingredients[4].text).toBe('1 bay leaf');
    expect(r.steps[0].text).toBe('Add 1 bay leaf and whisk in 1 jumbo egg.');
  });

  it('marks which step amounts changed', () => {
    const parts = scaleRecipe(bars, 2).steps[3].parts;
    expect(parts).toContainEqual({ amount: '1 tablespoon', changed: false });
    const doubled = scaleRecipe(bars, 2).steps[1].parts;
    expect(doubled).toEqual([
      'Melt ',
      { amount: '1 cup', changed: true },
      ' of the butter, then stir in ',
      { amount: '3 cups', changed: true },
      ' sugar.',
    ]);
  });

  it('keeps bay leaves and sprigs whole without being told', () => {
    const r = scaleRecipe({ ...bars, ingredients: [{ qty: 1, item: 'fresh thyme sprig' }] }, 2 / 3);
    expect(r.ingredients[0]).toMatchObject({
      text: '1 fresh thyme sprig',
      note: 'rounded from 2/3',
    });
  });

  it('pluralizes counted items', () => {
    expect(scaleRecipe(bars, 2).ingredients[5].text).toBe('2 medium carrots, finely diced');
  });

  it('suggests a pan and reminds about times and seasoning', () => {
    const r = scaleRecipe(bars, 1 / 2);
    expect(r.notes[0]).toBe('Use an 8x8 pan (a little thinner, so check it early).');
    expect(r.notes).toContain('Times are for the full recipe. Check doneness early.');
    expect(r.notes).toContain('Taste and adjust the salt and spices.');
    expect(scaleRecipe(bars, 2).notes[0]).toBe('Use a half sheet pan, or 2 9x13 pans.');
  });

  it('rounds servings to a half', () => {
    const r = scaleRecipe({ ...bars, servings: 4 }, 2 / 3);
    expect(r.servings).toBe(2.5);
    expect(r.servingsApprox).toBe(true);
  });
});

describe('pressure cooker', () => {
  const chili: Recipe = {
    ...bars,
    slug: 'test-chili',
    vessel: { kind: 'pressure-cooker', quarts: 6 },
    ingredients: [
      { key: 'beef', qty: 2, unit: 'pounds', item: 'ground beef' },
      { key: 'broth', qty: 1, unit: 'cup', item: 'broth', scale: { min: 0.75 } },
    ],
    steps: [{ text: 'Brown {beef} of beef, then add {broth} broth.' }],
  };

  it('scales to a pot size', () => {
    expect(scaleFactor(chili, { quarts: 3 })).toBe(0.5);
    const r = scaleRecipe(chili, { quarts: 3 });
    expect(r.ingredients.map((i) => i.text)).toEqual(['1 pound ground beef', '3/4 cup broth']);
    expect(r.ingredients[1].note).toBe('kept at the minimum');
    expect(r.steps[0].text).toBe('Brown 1 pound of beef, then add 3/4 cup broth.');
    expect(r.notes[0]).toBe(
      'Pressure time stays the same. Keep at least the minimum liquid your 3 qt pot needs.',
    );
  });

  it('warns when a bigger batch passes the fill line', () => {
    expect(scaleRecipe(chili, 2).notes[0]).toBe(
      'This is too much for one 6 qt pot. Cook it in batches. Pressure time stays the same; a fuller pot takes longer to come to pressure.',
    );
    const small = { ...chili, vessel: { kind: 'pressure-cooker' as const, quarts: 3 } };
    expect(scaleRecipe(small, 2).notes[0]).toMatch(
      /^This may pass the max fill line of a 3 qt pot\. Use a 6 qt pot\./,
    );
  });

  it('treats a pot size as 1x on a recipe with no pot', () => {
    expect(scaleFactor(bars, { quarts: 3 })).toBe(1);
  });
});

describe('toJsonLd', () => {
  it('sends steps with their amounts filled in, never braces', () => {
    const ld = toJsonLd(bars, 'https://x.test');
    const steps = ld['recipeInstructions'] as { text: string }[];
    expect(steps[1].text).toBe('Melt 1/2 cup of the butter, then stir in 1 1/2 cups sugar.');
    expect(steps.slice(0, 3).every((s) => !/[{}]/.test(s.text))).toBe(true);
  });
});

describe('stepText', () => {
  it('resolves braces at the recipe size', () => {
    expect(stepText(bars.steps[1], bars.ingredients)).toBe(
      'Melt 1/2 cup of the butter, then stir in 1 1/2 cups sugar.',
    );
  });

  it('leaves text with no braces alone', () => {
    expect(stepText(bars.steps[0], bars.ingredients)).toBe(bars.steps[0].text);
  });
});

describe('asChoice', () => {
  it('keeps real choices and reads anything else as 1', () => {
    expect(asChoice(2 / 3)).toBe(2 / 3);
    expect(asChoice({ quarts: 3 })).toEqual({ quarts: 3 });
    expect(asChoice({ factor: 2 })).toEqual({ factor: 2 });
    for (const bad of [undefined, null, '2', 0, -1, NaN, {}, { quarts: '3' }]) {
      expect(asChoice(bad)).toBe(1);
    }
  });
});

describe('parseScale and scaleParam', () => {
  it.each([
    ['2/3', 2 / 3, '2/3'],
    ['2', 2, '2'],
    ['1/2', 0.5, '1/2'],
    ['1-1/2', 1.5, '1-1/2'],
  ])('%s', (text, factor, param) => {
    expect(parseScale(text)).toBe(factor);
    expect(scaleParam(factor)).toBe(param);
  });

  it('reads a pot size', () => {
    expect(parseScale('3qt')).toEqual({ quarts: 3 });
    expect(scaleParam({ quarts: 3 })).toBe('3qt');
  });

  it('falls back to the recipe as written', () => {
    for (const text of [undefined, '', 'big', '0', '-2', '40']) expect(parseScale(text)).toBe(1);
    expect(scaleParam(1)).toBe('');
  });
});
