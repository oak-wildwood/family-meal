import { panNote, readPan } from './vessels';

describe('readPan', () => {
  it.each([
    ['9x13', 117],
    ['9x12x2', 108],
    ['9 x 5 loaf', 45],
    ['half sheet', 234],
  ])('%s → %s sq in', (size, area) => {
    expect(readPan(size)?.area).toBe(area);
  });

  it('reads a round pan', () => {
    expect(readPan('9 inch round')?.area).toBeCloseTo(63.6, 1);
    expect(readPan('a big one')).toBeUndefined();
  });
});

describe('panNote', () => {
  it('picks the closest standard pan of the same shape', () => {
    expect(panNote('9x12x2', 2 / 3)).toBe('Use an 11x7 pan (a little thinner, so check it early).');
    expect(panNote('9 inch round', 2)).toMatch(/^Use 2 9 inch round pans\.$/);
  });

  it('says nothing at 1x or for a pan it cannot read', () => {
    expect(panNote('9x13', 1)).toBeUndefined();
    expect(panNote('skillet', 2)).toBeUndefined();
  });
});
