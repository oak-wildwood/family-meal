import { EMPTY_KITCHEN, Kitchen, PlanMeal } from './kitchen.model';
import { asPlainText, groceryList, wouldAdd } from './groceries';

function meal(
  id: string,
  recipeId: string | null,
  goToId: string | null = null,
  extra: Partial<PlanMeal> = {},
): PlanMeal {
  return {
    id,
    recipeId,
    goToId,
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

const kitchen: Kitchen = {
  ...EMPTY_KITCHEN,
  ingredients: [
    { id: 'lemon', name: 'lemons', isStaple: false },
    { id: 'salmon', name: 'salmon fillets', isStaple: false },
    { id: 'salt', name: 'salt', isStaple: true },
    { id: 'rice', name: 'long-grain rice', isStaple: false },
    { id: 'soy', name: 'soy sauce', isStaple: false },
    { id: 'wontons', name: 'frozen wontons', isStaple: false },
  ],
  recipes: [
    {
      id: 'r1',
      slug: 'salmon',
      name: 'Sheet-pan salmon',
      tags: [],
      leftoverMeals: 0,
      ingredientIds: ['lemon', 'salmon', 'salt'],
    },
    {
      id: 'r2',
      slug: 'rice',
      name: 'Chicken fried rice',
      tags: [],
      leftoverMeals: 1,
      ingredientIds: ['rice', 'soy'],
    },
  ],
  goTos: [{ id: 'g1', name: 'Wonton soup', note: null, ingredientIds: ['wontons'] }],
  meals: [
    meal('m1', 'r1'),
    meal('m2', 'r2'),
    meal('m3', null, 'g1', { cookedAt: '2030-01-02T00:00:00Z' }),
  ],
  pantry: [
    { id: 'p1', ingredientId: 'salmon', state: 'have', place: 'fridge' },
    { id: 'p2', ingredientId: 'rice', state: 'out', place: 'pantry' },
    { id: 'p3', ingredientId: 'soy', state: 'low', place: 'pantry' },
    { id: 'p4', ingredientId: 'wontons', state: 'low', place: 'freezer' },
  ],
  groceries: [
    {
      id: 'gi1',
      ingredientId: null,
      name: 'Bagels',
      addedByHand: true,
      tickedAt: null,
      createdAt: '2030-01-01T00:00:00Z',
    },
    {
      id: 'gi2',
      ingredientId: null,
      name: 'Paper towels',
      addedByHand: true,
      tickedAt: '2030-01-03T00:00:00Z',
      createdAt: '2030-01-01T00:00:00Z',
    },
  ],
};

describe('groceryList', () => {
  const list = groceryList(kitchen);
  const lines = list.sections.flatMap((s) => s.lines);
  const byName = (name: string) => lines.find((l) => l.name === name);

  it('lists what queued meals need that the pantry lacks, saying which meal', () => {
    expect(byName('lemons')?.why).toBe('For Sheet-pan salmon');
    expect(byName('salmon fillets')).toBeUndefined();
  });

  it('never lists staples', () => {
    expect(byName('salt')).toBeUndefined();
  });

  it('merges a plan line with the pantry state of the same ingredient', () => {
    expect(byName('long-grain rice')?.why).toBe('For Chicken fried rice · out');
    expect(lines.filter((l) => l.name === 'long-grain rice')).toHaveLength(1);
  });

  it('lists pantry items marked Low or Out even with no meal needing them', () => {
    expect(byName('frozen wontons')?.why).toBe('Low in the pantry');
    expect(byName('frozen wontons')?.section).toBe('Frozen');
  });

  it('keeps hand-added items, and sinks ticked ones', () => {
    expect(byName('Bagels')?.why).toBe('Added');
    expect(list.ticked.map((l) => l.name)).toEqual(['Paper towels']);
    expect(list.toBuy).toBe(5);
  });

  it('groups by store section in walking order', () => {
    expect(list.sections.map((s) => s.section)).toEqual([
      'Produce',
      'Dairy and breakfast',
      'Pantry',
      'Frozen',
    ]);
  });

  it('copies as plain text, one item per line', () => {
    expect(asPlainText(list).split('\n')).toContain('lemons');
  });
});

describe('wouldAdd', () => {
  it('names what a meal would add to the list', () => {
    expect(wouldAdd(kitchen, ['lemon', 'salmon', 'salt', 'soy'])).toEqual(['lemons', 'soy sauce']);
  });
});
