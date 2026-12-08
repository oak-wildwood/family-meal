import { storyKitchen } from '../../../../src/storybook/kitchen-fixtures';
import { pantrySuggestions, pantrySummary, pantryView } from './pantry';

describe('pantryView', () => {
  it('groups by place in fridge, freezer, pantry order, A to Z', () => {
    const view = pantryView(storyKitchen);
    expect(view.places.map((p) => p.place)).toEqual(['fridge', 'freezer', 'pantry']);
    expect(view.places[0].rows.map((r) => r.name)).toEqual([
      'Cheddar',
      'Eggs',
      'Ground beef',
      'Lemons',
      'Milk',
      'Salmon fillets',
    ]);
    expect(pantrySummary(view)).toBe('13 items · 3 low · 2 out');
  });

  it('marks what the grocery list carries', () => {
    const rows = pantryView(storyKitchen).places.flatMap((p) => p.rows);
    const listed = rows.filter((r) => r.onList).map((r) => r.name);
    expect(listed).toContain('Lemons');
    expect(listed).toContain('Soy sauce');
    expect(listed).not.toContain('Cheddar');
  });

  it('filters by state and search, and drops empty places', () => {
    const out = pantryView(storyKitchen, '', 'out');
    expect(out.places.flatMap((p) => p.rows.map((r) => r.name))).toEqual([
      'Lemons',
      'Long-grain rice',
    ]);
    expect(pantryView(storyKitchen, 'RICE').places.map((p) => p.place)).toEqual(['pantry']);
  });

  it('says so when nothing is tracked', () => {
    expect(pantrySummary(pantryView({ ...storyKitchen, pantry: [] }))).toBe('Nothing tracked yet');
  });
});

describe('pantrySuggestions', () => {
  it('offers names not in the pantry, prefix matches first', () => {
    const tracked = new Set(storyKitchen.pantry.map((p) => p.ingredientId));
    const names = storyKitchen.ingredients.filter((i) => !tracked.has(i.id)).map((i) => i.name);
    const typed = names[0].slice(0, 3);
    const got = pantrySuggestions(storyKitchen, typed);
    expect(got.length).toBeGreaterThan(0);
    expect(got[0].toLowerCase().startsWith(typed)).toBe(true);
    expect(pantrySuggestions(storyKitchen, 'lemons')).toEqual([]);
    expect(pantrySuggestions(storyKitchen, '  ')).toEqual([]);
  });
});
