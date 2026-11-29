import { draftProgress, normalizeText } from './draft-progress';
import { DraftContent, DraftOriginal } from './draft.model';

/** An invented imported draft: copied description and steps, one unsure line, no cook time. */
function imported(): { content: DraftContent; original: DraftOriginal } {
  return {
    original: {
      description: 'A warming soup of red lentils and carrots.',
      steps: ['Soften the onion in oil.', 'Add the lentils and stock, then simmer.'],
    },
    content: {
      name: 'Test Lentil Soup',
      description: 'A warming soup of red lentils and carrots.',
      servings: 4,
      prepMinutes: 10,
      cookMinutes: null,
      totalMinutes: 40,
      category: 'Soup',
      tags: ['vegetarian'],
      ingredients: [
        {
          qty: 1,
          unit: 'cup',
          item: 'red lentils, rinsed',
          original: '1 cup red lentils, rinsed',
          ingredientName: 'red lentils',
          confirmed: true,
        },
        {
          qty: 2,
          item: 'carrots, diced',
          original: '2 carrots, diced',
          ingredientName: 'carrot',
          confirmed: false,
        },
      ],
      steps: [
        {
          text: 'Soften the onion in oil.',
          original: 'Soften the onion in oil.',
          writtenByOwner: false,
        },
        {
          text: 'Add the lentils and stock, then simmer.',
          original: 'Add the lentils and stock, then simmer.',
          writtenByOwner: false,
        },
      ],
      imagePath: null,
      notes: [],
    },
  };
}

describe('draftProgress', () => {
  it('lists what a fresh import still needs and blocks Publish with the reasons', () => {
    const { content, original } = imported();
    const p = draftProgress(content, original, 'site');
    expect(p.mustChange).toEqual([
      { kind: 'description' },
      { kind: 'step', index: 0 },
      { kind: 'step', index: 1 },
    ]);
    expect(p.toConfirm).toEqual([{ kind: 'ingredient', index: 1 }]);
    expect(p.gaps).toEqual([{ field: 'cookMinutes', required: true }]);
    expect(p.left).toBe(5);
    expect(p.canPublish).toBe(false);
    expect(p.blockedReason).toBe(
      'Rewrite the description and 2 steps in your own words · Add cook time',
    );
  });

  it('enables Publish once the text is rewritten and the required details are filled', () => {
    const { content, original } = imported();
    content.description = 'Red lentils and carrots simmered into a thick soup.';
    content.steps[0].text = 'Cook the onion gently until soft.';
    content.steps[1].text = 'Stir in the lentils and stock and let it bubble until thick.';
    content.cookMinutes = 30;
    content.category = null;
    content.tags = [];
    const p = draftProgress(content, original, 'site');
    expect(p.mustChange).toEqual([]);
    expect(p.canPublish).toBe(true);
    expect(p.blockedReason).toBeNull();
    // The unsure line and the optional gaps are still counted, but don't block.
    expect(p.left).toBe(3);
    expect(p.gaps.every((g) => !g.required)).toBe(true);
  });

  it('does not count case, spacing or a full stop as a rewrite', () => {
    const { content, original } = imported();
    content.steps[0].text = '  soften the ONION   in oil ';
    expect(draftProgress(content, original, 'site').mustChange).toContainEqual({
      kind: 'step',
      index: 0,
    });
  });

  it('catches a step moved to another position', () => {
    const { content, original } = imported();
    content.steps.reverse();
    const steps = draftProgress(content, original, 'site').mustChange.filter(
      (t) => t.kind === 'step',
    );
    expect(steps).toHaveLength(2);
  });

  it('lets "I wrote this myself" count only on a Claude card', () => {
    const { content, original } = imported();
    content.steps.forEach((s) => (s.writtenByOwner = true));
    const onSite = draftProgress(content, original, 'site').mustChange;
    const onCard = draftProgress(content, original, 'claude-card').mustChange;
    expect(onSite.filter((t) => t.kind === 'step')).toHaveLength(2);
    expect(onCard.filter((t) => t.kind === 'step')).toHaveLength(0);
  });

  it('treats an empty description as one to write', () => {
    const { content } = imported();
    content.description = ' ';
    expect(draftProgress(content, {}, 'pasted').mustChange).toContainEqual({ kind: 'description' });
  });

  it('blocks Publish on a line with no standard name and on missing servings', () => {
    const { content, original } = imported();
    content.description = 'Rewritten.';
    content.steps.forEach((s, i) => (s.text = `My step ${i}`));
    content.cookMinutes = 30;
    content.ingredients[1].ingredientName = null;
    content.servings = null;
    const p = draftProgress(content, original, 'site');
    expect(p.canPublish).toBe(false);
    expect(p.blockedReason).toBe('1 ingredient needs a name · Add servings');
  });

  it('counts a fractional servings or time as missing, as the database does', () => {
    const { content, original } = imported();
    content.cookMinutes = 30;
    content.servings = 2.5;
    content.prepMinutes = 12.5;
    expect(draftProgress(content, original, 'site').gaps).toEqual([
      { field: 'servings', required: true },
      { field: 'prepMinutes', required: true },
    ]);
  });

  it('accepts zero minutes as a filled time', () => {
    const { content, original } = imported();
    content.cookMinutes = 0;
    expect(draftProgress(content, original, 'site').gaps).toEqual([]);
  });
});

describe('normalizeText', () => {
  it('lowercases, collapses spacing and drops a trailing full stop', () => {
    expect(normalizeText('  Simmer   GENTLY. ')).toBe('simmer gently');
    expect(normalizeText(null)).toBe('');
  });
});
