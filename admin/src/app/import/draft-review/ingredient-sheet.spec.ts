import { parseQuantity } from './ingredient-sheet';

describe('parseQuantity', () => {
  it('reads whole numbers, fractions and mixed numbers', () => {
    expect(parseQuantity('2')).toBe(2);
    expect(parseQuantity('1/2')).toBe(0.5);
    expect(parseQuantity('1 1/2')).toBe(1.5);
    expect(parseQuantity('0.25')).toBe(0.25);
  });

  it('leaves an empty or unreadable quantity out', () => {
    expect(parseQuantity('')).toBeUndefined();
    expect(parseQuantity('a pinch')).toBeUndefined();
  });
});
