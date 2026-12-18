import { parseQuantity, parseStep, readAmount } from './step-tokens';

describe('parseStep', () => {
  it('splits text and amounts', () => {
    expect(parseStep('Add {butter*1/2} of the butter and {~1 cup} broth.')).toEqual([
      'Add ',
      { kind: 'line', key: 'butter', part: 0.5 },
      ' of the butter and ',
      { kind: 'own', qty: 1, unit: 'cup', approx: true },
      ' broth.',
    ]);
  });

  it('reads a whole line and a unitless own amount', () => {
    expect(parseStep('{salt}')).toEqual([{ kind: 'line', key: 'salt', part: 1 }]);
    expect(parseStep('{2} cloves')).toEqual([{ kind: 'own', qty: 2, approx: false }, ' cloves']);
  });

  it('leaves braces that are not amounts alone', () => {
    expect(parseStep('Use {a good pan} and {butter*0}.')).toEqual([
      'Use {a good pan} and {butter*0}.',
    ]);
  });
});

describe('parseQuantity', () => {
  it.each([
    ['1', 1],
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    ['1½', 1.5],
    ['¾', 0.75],
    ['.5', 0.5],
    ['1/0', undefined],
    ['a', undefined],
  ])('%s → %s', (text, expected) => {
    expect(parseQuantity(text)).toBe(expected);
  });

  it('reads an amount with its unit', () => {
    expect(readAmount('1 1/2 cups')).toEqual({ qty: 1.5, unit: 'cups' });
    expect(readAmount('cups')).toBeUndefined();
  });
});
