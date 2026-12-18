import type { DraftProgress } from '@shared/drafts/draft.model';
import { summaryLines } from './summary-text';

const none: DraftProgress = {
  copied: [],
  empty: [],
  mismatched: [],
  toConfirm: [],
  gaps: [],
  left: 0,
  canPublish: true,
  blockedReason: null,
};

describe('summaryLines', () => {
  it('says nothing when nothing is left', () => {
    expect(summaryLines(none)).toEqual([]);
  });

  it('names the copied description and steps as optional', () => {
    const [line] = summaryLines({
      ...none,
      copied: [{ kind: 'description' }, { kind: 'step', index: 2 }, { kind: 'step', index: 3 }],
    });
    expect(line).toEqual({
      kind: 'rewrite',
      text: "Description and 2 steps in the source's words",
      sub: 'Optional. Rewrite if you like',
    });
  });

  it('counts one step without a plural', () => {
    expect(summaryLines({ ...none, copied: [{ kind: 'step', index: 0 }] })[0].text).toBe(
      "1 step in the source's words",
    );
  });

  it('counts the guesses to confirm', () => {
    const lines = summaryLines({ ...none, toConfirm: [{ kind: 'ingredient', index: 1 }] });
    expect(lines[0]).toEqual({
      kind: 'guess',
      text: '1 ingredient to confirm',
      sub: 'Required to publish',
    });
  });

  it('lists empty text first, as required', () => {
    const lines = summaryLines({
      ...none,
      empty: [{ kind: 'description' }, { kind: 'step', index: 1 }],
      copied: [{ kind: 'step', index: 0 }],
    });
    expect(lines[0]).toEqual({
      kind: 'empty',
      text: 'Description and 1 step empty',
      sub: 'Required to publish',
    });
    expect(lines[1].text).toBe("1 step in the source's words");
  });

  it('puts the optional rewrite line last', () => {
    const lines = summaryLines({
      ...none,
      copied: [{ kind: 'step', index: 0 }],
      toConfirm: [{ kind: 'ingredient', index: 1 }],
    });
    expect(lines.map((l) => l.kind)).toEqual(['guess', 'rewrite']);
  });

  it('lists the missing details', () => {
    const lines = summaryLines({
      ...none,
      gaps: [
        { field: 'cookMinutes', required: true },
        { field: 'servings', required: true },
        { field: 'category', required: false },
      ],
    });
    expect(lines[0]).toEqual({
      kind: 'gap',
      text: 'Cook time, servings and category missing',
      sub: 'AnyList shows the times',
    });
  });

  it('marks optional gaps as optional', () => {
    const lines = summaryLines({ ...none, gaps: [{ field: 'tags', required: false }] });
    expect(lines[0]).toEqual({ kind: 'gap', text: 'Tags missing', sub: 'Optional' });
  });

  it('names a step that asks for more than the list, as optional', () => {
    const one = summaryLines({
      ...none,
      mismatched: [{ index: 2, says: '2 pounds', listed: '1 pound' }],
    });
    expect(one).toEqual([
      {
        kind: 'amount',
        text: 'Step 3 asks for more than the list',
        sub: 'Optional. Check the amounts match',
      },
    ]);
    const two = summaryLines({
      ...none,
      mismatched: [
        { index: 0, says: '2 cups', listed: '1 cup' },
        { index: 1, says: '3 cups', listed: '1 cup' },
      ],
    });
    expect(two[0].text).toBe('2 steps ask for more than the list');
    const oneStep = summaryLines({
      ...none,
      mismatched: [
        { index: 1, says: '2 cups', listed: '1 cup' },
        { index: 1, says: '3 pounds', listed: '1 pound' },
      ],
    });
    expect(oneStep[0].text).toBe('Step 2 asks for more than the list');
  });
});
