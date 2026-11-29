import type { DraftProgress } from '../draft-shapes';
import { summaryLines } from './summary-text';

const none: DraftProgress = {
  mustChange: [],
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

  it('names the description and counts the steps to rewrite', () => {
    const [line] = summaryLines({
      ...none,
      mustChange: [
        { kind: 'description' },
        { kind: 'step', index: 2 },
        { kind: 'step', index: 3 },
      ],
    });
    expect(line).toEqual({
      kind: 'rewrite',
      text: 'Description and 2 steps to rewrite',
      sub: 'Required to publish',
    });
  });

  it('counts one step without a plural', () => {
    expect(summaryLines({ ...none, mustChange: [{ kind: 'step', index: 0 }] })[0].text).toBe(
      '1 step to rewrite',
    );
  });

  it('counts the guesses to confirm', () => {
    const lines = summaryLines({ ...none, toConfirm: [{ kind: 'ingredient', index: 1 }] });
    expect(lines[0].text).toBe('1 ingredient to confirm');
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
});
