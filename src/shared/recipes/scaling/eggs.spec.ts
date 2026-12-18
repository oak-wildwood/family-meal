import { Ingredient } from '../recipe.model';
import { isEggLine, scaleEggs } from './eggs';

const eggs = (qty: number, item = 'large eggs'): Ingredient => ({ qty, item });

describe('scaleEggs', () => {
  it('picks the egg size that matches the scaled weight', () => {
    expect(scaleEggs(eggs(2, 'large eggs, room temperature'), 2 / 3)).toEqual({
      text: '1 jumbo egg, room temperature',
      amount: '1',
      item: 'jumbo egg, room temperature',
      eggs: '1 jumbo egg',
      note: 'about 1 1/3 large eggs',
    });
  });

  it('keeps the line as written when the count comes out whole', () => {
    expect(scaleEggs(eggs(2), 1 / 2)).toEqual({
      text: '1 large egg',
      amount: '1',
      item: 'large egg',
      eggs: '1 large egg',
    });
    expect(scaleEggs(eggs(2, 'eggs'), 3)).toEqual({
      text: '6 eggs',
      amount: '6',
      item: 'eggs',
      eggs: '6 eggs',
    });
    expect(scaleEggs(eggs(2, 'eggs, beaten'), 3).text).toBe('6 eggs, beaten');
  });

  it('makes up the rest with beaten egg when no whole eggs fit', () => {
    expect(scaleEggs(eggs(1), 1 / 2)).toEqual({
      text: '1 1/2 tablespoons beaten egg',
      amount: '1 1/2 tablespoons',
      item: 'beaten egg',
      eggs: '1 1/2 tablespoons beaten egg',
      note: 'about 1/2 large egg',
    });
    expect(scaleEggs(eggs(3), 1 / 2)).toEqual({
      text: '1 large egg + 1 1/2 tablespoons beaten egg',
      amount: '1',
      item: 'large egg + 1 1/2 tablespoons beaten egg',
      eggs: '1 large egg + 1 1/2 tablespoons beaten egg',
      note: 'about 1 1/2 large eggs',
    });
  });

  it('keeps other words before the size', () => {
    expect(scaleEggs(eggs(2, 'pasture-raised large eggs'), 2 / 3).text).toBe(
      '1 pasture-raised jumbo egg',
    );
  });
});

describe('isEggLine', () => {
  it.each([
    [{ qty: 2, item: 'large eggs' }, true],
    [{ qty: 1, item: 'egg, beaten' }, true],
    [{ qty: 2, item: 'egg yolks' }, false],
    [{ qty: 1, unit: 'cup', item: 'egg whites' }, false],
    [{ qty: 1, item: 'eggplant' }, false],
    [{ qty: 12, item: 'egg roll wrappers' }, false],
    [{ item: 'eggs, for brushing' }, false],
  ])('%o → %s', (line, expected) => {
    expect(isEggLine(line as Ingredient)).toBe(expected);
  });
});
