import { DraftContent } from './draft.model';
import { linkedContent, plainContent } from './draft-scaling';

const content: DraftContent = {
  name: 'Test',
  description: 'A test.',
  servings: 2,
  prepMinutes: 0,
  cookMinutes: 0,
  totalMinutes: 0,
  category: null,
  tags: [],
  imagePath: null,
  notes: [],
  ingredients: [
    {
      qty: 2,
      unit: 'tablespoons',
      item: 'butter, divided',
      original: '',
      ingredientName: 'butter',
      confirmed: true,
    },
  ],
  steps: [{ text: 'Melt 1 tablespoon of the butter.', original: null, writtenByOwner: false }],
};

describe('draft scaling', () => {
  it('links amounts before publishing and reads them back as words for editing', () => {
    const linked = linkedContent(content);
    expect(linked.ingredients[0].key).toBe('butter');
    expect(linked.ingredients[0].ingredientName).toBe('butter');
    expect(linked.steps[0]).toEqual({
      ...content.steps[0],
      text: 'Melt {butter*1/2} of the butter.',
    });
    expect(plainContent(linked).steps[0].text).toBe('Melt 1 tablespoon of the butter.');
  });

  it('returns plain content as it is', () => {
    expect(plainContent(content)).toBe(content);
  });
});
