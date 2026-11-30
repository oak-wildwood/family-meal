import { fitWithin } from './photo-file';

describe('fitWithin', () => {
  it('shrinks the longest side to the limit, keeping the shape', () => {
    expect(fitWithin(4000, 3000)).toEqual([1600, 1200]);
    expect(fitWithin(3000, 4000)).toEqual([1200, 1600]);
  });

  it('never enlarges a small photo', () => {
    expect(fitWithin(800, 600)).toEqual([800, 600]);
  });
});
