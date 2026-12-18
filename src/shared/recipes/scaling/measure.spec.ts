import { formatMeasured, measure } from './measure';

const show = (qty: number, unit?: string, keep = false) => formatMeasured(measure(qty, unit, keep));

describe('measure', () => {
  it.each([
    // [qty, unit, expected]
    [6, 'tablespoons', '1/4 cup + 2 tablespoons'],
    [(2 / 3) * 2, 'tablespoons', '1 tablespoon + 1 teaspoon'],
    [2 / 3, 'tablespoon', '2 teaspoons'],
    [(2 / 3) * 0.25, 'cup', '2 tablespoons + 2 teaspoons'],
    [(2 / 3) * 0.75, 'cup', '1/2 cup'],
    [2 * 0.75, 'cup', '1 1/2 cups'],
    [0.5 * 1.5, 'teaspoons', '3/4 teaspoon'],
    [(2 / 3) * 0.5, 'teaspoon', '1/4 teaspoon'],
    [(2 / 3) * 2, 'teaspoons', '1 1/4 teaspoons'],
    [0.5 * 0.25, 'teaspoon', '1/8 teaspoon'],
    [3 * 1, 'teaspoon', '1 tablespoon'],
    [4, 'tablespoons', '1/4 cup'],
    [0.25 * 0.125, 'teaspoon', 'a pinch'],
    [2 * 0.333, 'cup', '2/3 cup'],
    [8 * 3, 'cups', '24 cups'],
  ])('%s %s → %s', (qty, unit, expected) => {
    expect(show(qty, unit)).toBe(expected);
  });

  it('reads fl. oz. with its periods', () => {
    expect(show(2, 'fl. oz.')).toBe('1/4 cup');
  });

  it('answers abbreviations in kind', () => {
    expect(show(6, 'tbsp')).toBe('1/4 cup + 2 tbsp');
    expect(show(2, 'T')).toBe('2 tbsp');
  });

  it.each([
    [(2 / 3) * 8, 'ounces', '5 ounces'],
    [0.5 * 3, 'oz', '1 1/2 oz'],
    [2 * 12, 'ounces', '1 1/2 pounds'],
    [(2 / 3) * 0.5, 'pound', '5 ounces'],
    [2 * 1, 'pound', '2 pounds'],
    [1.4 * 16, 'ounces', '1 pound + 6 ounces'],
  ])('weight %s %s → %s', (qty, unit, expected) => {
    expect(show(qty, unit)).toBe(expected);
  });

  it('keeps metric in decimals', () => {
    expect(show((2 / 3) * 250, 'g')).toBe('170 g');
    expect(show(3 * 500, 'grams')).toBe('1.5 kilograms');
    expect(show(0.5 * 30, 'ml')).toBe('15 ml');
  });

  it('rounds counts and agrees the unit word', () => {
    expect(show(0.5 * 2, 'slices')).toBe('1 slice');
    expect(show((2 / 3) * 2, 'slices')).toBe('1 1/2 slices');
    expect(show((2 / 3) * 1, 'can (14 oz)')).toBe('2/3 can (14 oz)');
    expect(show(2 * 1, 'can (14 oz)')).toBe('2 cans (14 oz)');
    expect(show((2 / 3) * 2)).toBe('1 1/2');
    expect(show(0.5 * 0.5)).toBe('1/4');
  });

  it('keeps the written unit at 1x when the number reads cleanly', () => {
    expect(show(6, 'tablespoons', true)).toBe('6 tablespoons');
    expect(show(1, 'tablespoons', true)).toBe('1 tablespoon');
    expect(show(1 / 12, 'cup', true)).toBe('1 tablespoon + 1 teaspoon');
  });
});
