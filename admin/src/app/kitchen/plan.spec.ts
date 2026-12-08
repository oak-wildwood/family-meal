import { PlanMeal } from './kitchen.model';
import {
  dropIndex,
  cookedThisPlan,
  history,
  inTheFridge,
  lastHad,
  moved,
  pantryNeeds,
  placed,
  planSummary,
  positionFor,
  queued,
} from './plan';

function meal(id: string, extra: Partial<PlanMeal> = {}): PlanMeal {
  return {
    id,
    recipeId: `r-${id}`,
    goToId: null,
    position: 1,
    lunch: false,
    hasLeftovers: false,
    leftoverServings: null,
    cookedAt: null,
    leftoversEatenAt: null,
    archivedAt: null,
    createdAt: '2030-01-01T00:00:00Z',
    ...extra,
  };
}

const meals = [
  meal('b', { position: 2 }),
  meal('a', { position: 1 }),
  meal('c', { cookedAt: '2030-01-05T00:00:00Z', hasLeftovers: true }),
  meal('d', { cookedAt: '2030-01-04T00:00:00Z' }),
  meal('old', {
    recipeId: 'r-a',
    cookedAt: '2029-12-01T00:00:00Z',
    archivedAt: '2029-12-03T00:00:00Z',
  }),
];

describe('the plan', () => {
  it('queues uncooked meals by position', () => {
    expect(queued(meals).map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('keeps this plan’s cooked meals, oldest first', () => {
    expect(cookedThisPlan(meals).map((m) => m.id)).toEqual(['d', 'c']);
  });

  it('shows leftovers in the fridge until marked eaten', () => {
    expect(inTheFridge(meals).map((m) => m.id)).toEqual(['c']);
    expect(
      inTheFridge([meal('c', { cookedAt: 'x', hasLeftovers: true, leftoversEatenAt: 'y' })]),
    ).toEqual([]);
  });

  it('lists history newest first, archived included', () => {
    expect(history(meals).map((m) => m.id)).toEqual(['c', 'd', 'old']);
  });

  it('finds when each meal was last had', () => {
    expect(lastHad(meals).get('r:r-a')).toBe('2029-12-01T00:00:00Z');
    expect(lastHad(meals).get('r:r-c')).toBe('2030-01-05T00:00:00Z');
  });

  it('summarizes without dates', () => {
    expect(planSummary(meals)).toBe('4 dinners planned · 2 cooked · leftovers from 1');
    expect(planSummary([])).toBe('0 dinners planned');
  });

  it('flags only Low and Out pantry items', () => {
    const state = new Map([
      ['x', 'low' as const],
      ['y', 'have' as const],
      ['z', 'out' as const],
    ]);
    expect(pantryNeeds(['x', 'y', 'z', 'w', 'x'], state)).toEqual(['x', 'z']);
  });

  it('places new meals at the end or the top', () => {
    const q = queued(meals);
    expect(positionFor('end', q)).toBe(3);
    expect(positionFor('top', q)).toBe(0);
    expect(positionFor('end', [])).toBe(1);
  });

  it('moves a meal up or down, and not past an end', () => {
    const q = queued(meals);
    expect(moved(q, 'b', -1)?.map((m) => m.id)).toEqual(['b', 'a']);
    expect(moved(q, 'a', -1)).toBeNull();
    expect(placed(q, 'a', 5).map((m) => m.id)).toEqual(['b', 'a']);
  });
});

describe('dropIndex', () => {
  it('moves down to just before the marked card', () => {
    // From 0, the line before card 2 means it lands between cards 1 and 2: index 1.
    expect(dropIndex(0, 2)).toBe(1);
    expect(dropIndex(0, 4)).toBe(3);
  });
  it('moves up to the marked slot', () => {
    expect(dropIndex(3, 0)).toBe(0);
    expect(dropIndex(3, 1)).toBe(1);
  });
  it('ignores the gaps on either side of the card', () => {
    expect(dropIndex(2, 2)).toBeNull();
    expect(dropIndex(2, 3)).toBeNull();
  });
});
