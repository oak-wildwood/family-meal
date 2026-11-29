import { parseQuantity, splitIngredientLine } from './ingredient-line';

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
  ];
  for (const [line, expected] of cases) {
    it(line, () => expect(splitIngredientLine(line)).toEqual(expected));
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
