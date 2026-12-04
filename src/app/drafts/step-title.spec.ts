import { splitStepTitle } from './step-title';

describe('splitStepTitle', () => {
  it('moves a short lead-in into the title', () => {
    expect(
      splitStepTitle('Make the peanut crisp: Stir the chopped peanuts and the oil together.'),
    ).toEqual({
      title: 'Make the peanut crisp',
      text: 'Stir the chopped peanuts and the oil together.',
    });
  });

  it('leaves a step without a lead-in alone', () => {
    expect(splitStepTitle('Bake for 20 minutes, until golden.')).toEqual({
      text: 'Bake for 20 minutes, until golden.',
    });
  });

  it('ignores a colon in a time or a ratio', () => {
    expect(splitStepTitle('Mix flour and water 2:1 and rest until 10:30.')).toEqual({
      text: 'Mix flour and water 2:1 and rest until 10:30.',
    });
  });

  it('ignores a colon after a full sentence', () => {
    const step = 'Heat the oven. Then add the following: oil and salt.';
    expect(splitStepTitle(step)).toEqual({ text: step });
  });

  it('ignores a lead-in longer than eight words', () => {
    const step = 'Once the onions are soft and golden and smell sweet: add the garlic.';
    expect(splitStepTitle(step)).toEqual({ text: step });
  });

  it('does not make "Step 2" a title', () => {
    expect(splitStepTitle('Step 2: Add the stock.')).toEqual({ text: 'Step 2: Add the stock.' });
  });

  it('keeps a label like "Note" or "Optional" in the step text', () => {
    for (const step of ['Note: don’t overmix the batter.', 'Optional: top with chives.']) {
      expect(splitStepTitle(step)).toEqual({ text: step });
    }
  });
});
