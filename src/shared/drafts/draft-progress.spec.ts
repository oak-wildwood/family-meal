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
    expect(p.copied).toEqual([
      { kind: 'description' },
      { kind: 'step', index: 0 },
      { kind: 'step', index: 1 },
    ]);
    expect(p.toConfirm).toEqual([{ kind: 'ingredient', index: 1 }]);
    expect(p.gaps).toEqual([{ field: 'cookMinutes', required: true }]);
    // Copied text is a reminder only, so it isn't counted as left.
    expect(p.left).toBe(2);
    expect(p.canPublish).toBe(false);
    expect(p.blockedReason).toBe('Confirm 1 ingredient · Add cook time');
  });

  it("enables Publish with the source's words once the lines are confirmed and the details filled", () => {
    const { content, original } = imported();
    content.ingredients[1].confirmed = true;
    content.cookMinutes = 30;
    content.category = null;
    content.tags = [];
    const p = draftProgress(content, original, 'site');
    expect(p.canPublish).toBe(true);
    expect(p.blockedReason).toBeNull();
    // The copied text and the optional gaps are still counted, but don't block.
    expect(p.copied).toHaveLength(3);
    expect(p.left).toBe(2);
    expect(p.gaps.every((g) => !g.required)).toBe(true);
  });

  it('notes a step that asks for more than the list, without blocking Publish', () => {
    const { content, original } = imported();
    content.steps[1] = { ...content.steps[1], text: 'Add 2 cups red lentils and the stock.' };
    content.ingredients[1].confirmed = true;
    content.cookMinutes = 30;
    const p = draftProgress(content, original, 'site');
    expect(p.mismatched).toEqual([{ index: 1, says: '2 cups', listed: '1 cup' }]);
    expect(p.canPublish).toBe(true);
    expect(p.left).toBe(0);
  });

  it('blocks Publish on an empty description or step', () => {
    const { content, original } = imported();
    content.ingredients[1].confirmed = true;
    content.cookMinutes = 30;
    content.description = ' ';
    content.steps[1].text = '';
    const p = draftProgress(content, original, 'site');
    expect(p.blockedReason).toBe('Add a description · Add words to 1 empty step');
    expect(p.empty).toEqual([{ kind: 'description' }, { kind: 'step', index: 1 }]);
    expect(p.copied).toEqual([{ kind: 'step', index: 0 }]);
  });

  it('does not count case, spacing or a full stop as a rewrite', () => {
    const { content, original } = imported();
    content.steps[0].text = '  soften the ONION   in oil ';
    expect(draftProgress(content, original, 'site').copied).toContainEqual({
      kind: 'step',
      index: 0,
    });
  });

  it('still counts a step as copied when its lead-in became the title', () => {
    const { content, original } = imported();
    original.steps![0] = 'Start: Soften the onion in oil.';
    content.steps[0] = { ...content.steps[0], title: 'Start', text: 'Soften the onion in oil.' };
    expect(draftProgress(content, original, 'site').copied).toContainEqual({
      kind: 'step',
      index: 0,
    });
  });

  it('catches a step moved to another position', () => {
    const { content, original } = imported();
    content.steps.reverse();
    const steps = draftProgress(content, original, 'site').copied.filter((t) => t.kind === 'step');
    expect(steps).toHaveLength(2);
  });

  it('lets "I wrote this myself" count only on a Claude card', () => {
    const { content, original } = imported();
    content.steps.forEach((s) => (s.writtenByOwner = true));
    const onSite = draftProgress(content, original, 'site').copied;
    const onCard = draftProgress(content, original, 'claude-card').copied;
    expect(onSite.filter((t) => t.kind === 'step')).toHaveLength(2);
    expect(onCard.filter((t) => t.kind === 'step')).toHaveLength(0);
  });

  it('treats an empty description as empty, not copied', () => {
    const { content } = imported();
    content.description = ' ';
    const p = draftProgress(content, {}, 'pasted');
    expect(p.empty).toContainEqual({ kind: 'description' });
    expect(p.copied).not.toContainEqual({ kind: 'description' });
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
    expect(p.blockedReason).toBe('Confirm 1 ingredient · Add servings');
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
