import { placeFor, sectionFor } from './sections';

describe('sectionFor', () => {
  it('guesses a store section from the name', () => {
    expect(sectionFor('lemons')).toBe('Produce');
    expect(sectionFor('green onions')).toBe('Produce');
    expect(sectionFor('salmon fillets')).toBe('Meat and fish');
    expect(sectionFor('milk')).toBe('Dairy and breakfast');
    expect(sectionFor('Bagels')).toBe('Dairy and breakfast');
    expect(sectionFor('Paper towels')).toBe('Household');
    expect(sectionFor('frozen wontons')).toBe('Frozen');
  });

  it('keeps spices and tortillas out of produce and meat', () => {
    expect(sectionFor('black pepper', 'pantry')).toBe('Pantry');
    expect(sectionFor('ground cumin', 'pantry')).toBe('Pantry');
    expect(sectionFor('corn tortillas')).toBe('Bakery');
    expect(sectionFor('ground beef')).toBe('Meat and fish');
    expect(sectionFor('bean sprouts')).toBe('Produce');
  });

  it('falls back on where the pantry keeps it', () => {
    expect(sectionFor('soy sauce', 'pantry')).toBe('Pantry');
    expect(sectionFor('peas', 'freezer')).toBe('Frozen');
    expect(sectionFor('mystery')).toBe('Other');
  });
});

describe('placeFor', () => {
  it('guesses where a new pantry item lives', () => {
    expect(placeFor('frozen peas')).toBe('freezer');
    expect(placeFor('cheddar')).toBe('fridge');
    expect(placeFor('lemons')).toBe('fridge');
    expect(placeFor('onions')).toBe('pantry');
    expect(placeFor('brown lentils')).toBe('pantry');
  });
});
