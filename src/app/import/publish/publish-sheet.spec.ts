import { slugProblem } from './publish-sheet';

describe('slugProblem', () => {
  it('lets a free, well-formed slug through', () => {
    expect(slugProblem('herby-lentil-salad', null)).toBeNull();
    expect(slugProblem('dal2', null)).toBeNull();
  });

  it('asks for a slug when there is none', () => {
    expect(slugProblem('', null)).toBe('Give the recipe a link.');
  });

  it('refuses capitals, spaces, edge and double dashes, and other characters', () => {
    for (const bad of [
      'Lentil-salad',
      'lentil salad',
      '-lentil',
      'lentil-',
      'lentil--salad',
      'lentil_salad',
      'café',
    ]) {
      expect(slugProblem(bad, null)).toBe('Use lowercase letters, numbers and single dashes.');
    }
  });

  it('refuses a slug another recipe has', () => {
    expect(
      slugProblem('lentil-salad', { by: 'Lemony Lentil Salad', suggestion: 'lentil-salad-2' }),
    ).toBe("Pick a link that isn't taken.");
  });
});
