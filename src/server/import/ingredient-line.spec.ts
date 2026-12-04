import {
  isPageControl,
  parseQuantity,
  splitIngredientLine,
  tidyIngredientLine,
} from './ingredient-line';

describe('splitIngredientLine', () => {
  const cases: [string, ReturnType<typeof splitIngredientLine>][] = [
    [
      '1 1/2 cups brown lentils, rinsed',
      { qty: 1.5, unit: 'cups', item: 'brown lentils, rinsed', sure: true },
    ],
    ['2 tablespoons olive oil', { qty: 2, unit: 'tablespoons', item: 'olive oil', sure: true }],
    ['½ tsp. salt', { qty: 0.5, unit: 'tsp', item: 'salt', sure: true }],
    ['1½ cups stock', { qty: 1.5, unit: 'cups', item: 'stock', sure: true }],
    [
      '1 can (14 oz) diced tomatoes',
      { qty: 1, unit: 'can (14 oz)', item: 'diced tomatoes', sure: true },
    ],
    ['3 garlic cloves, minced', { qty: 3, item: 'garlic cloves, minced', sure: true }],
    ['1 large onion', { qty: 1, item: 'large onion', sure: true }],
    ['200 g pasta', { qty: 200, unit: 'g', item: 'pasta', sure: true }],
    ['Salt and pepper, to taste', { item: 'Salt and pepper, to taste', sure: true }],
    ['2-3 cloves garlic', { qty: 2, unit: 'cloves', item: 'garlic', sure: false }],
    ['1 to 2 cups water', { qty: 1, unit: 'cups', item: 'water', sure: false }],
    ['2 (14 oz) cans beans', { qty: 2, item: '(14 oz) cans beans', sure: false }],
    ['- 1 cup of rice', { qty: 1, unit: 'cup', item: 'rice', sure: true }],
    // WP Recipe Maker lines (RecipeTin Eats and others): notes in "(, …)", metric first.
    ['2 garlic cloves (, minced)', { qty: 2, item: 'garlic cloves, minced', sure: true }],
    [
      '30 g / 2 tbsp unsalted butter (, melted)',
      { qty: 30, unit: 'g', item: 'unsalted butter, melted', sure: true },
    ],
    [
      '1 1/4 kg / 2.5 lb starchy potatoes (, Russet, Sebago, Maris Piper (Note 2))',
      {
        qty: 1.25,
        unit: 'kg',
        item: 'starchy potatoes, Russet, Sebago, Maris Piper',
        sure: true,
      },
    ],
    ['1 1/2 cups heavy cream ()', { qty: 1.5, unit: 'cups', item: 'heavy cream', sure: true }],
  ];
  for (const [line, expected] of cases) {
    it(line, () => expect(splitIngredientLine(line)).toEqual(expected));
  }
});

describe('tidyIngredientLine', () => {
  const cases: [string, string][] = [
    ['2 garlic cloves (, minced)', '2 garlic cloves, minced'],
    ['1 onion ( , finely chopped )', '1 onion, finely chopped'],
    ['salt (Note 3)', 'salt'],
    ['1 cup stock (see notes)', '1 cup stock'],
    ['1 cup stock (low sodium) ()', '1 cup stock (low sodium)'],
    ['1 lemon (, zest only (Note 1))', '1 lemon, zest only'],
    ['2 eggs (, beaten), at room temperature', '2 eggs, beaten, at room temperature'],
    ['1 tin tomatoes (400g)', '1 tin tomatoes (400g)'],
    ['1 cup flour (unclosed', '1 cup flour (unclosed'],
  ];
  for (const [line, expected] of cases) {
    it(line, () => expect(tidyIngredientLine(line)).toBe(expected));
  }
});

describe('parseQuantity', () => {
  it('reads whole numbers, decimals, fractions and mixed numbers', () => {
    expect(parseQuantity('2')).toBe(2);
    expect(parseQuantity('0.25')).toBe(0.25);
    expect(parseQuantity('3/4')).toBe(0.75);
    expect(parseQuantity('1 1/3')).toBeCloseTo(1.333, 3);
    expect(parseQuantity('⅔')).toBeCloseTo(0.667, 3);
    expect(parseQuantity('1/0')).toBeUndefined();
  });
});

describe('isPageControl', () => {
  it('spots the page’s own buttons', () => {
    expect(isPageControl('Deselect All')).toBe(true);
    expect(isPageControl('  add to  shopping list ')).toBe(true);
  });

  it('leaves real ingredients alone', () => {
    expect(isPageControl('1/4 cup creamy peanut butter')).toBe(false);
    expect(isPageControl('Salt, to taste')).toBe(false);
  });
});
