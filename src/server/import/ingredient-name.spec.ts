import { candidateName, guessIngredientName } from './ingredient-name';

const EXISTING = [
  'brown lentils',
  'butter',
  'carrot',
  'chicken',
  'olive oil',
  'sweet paprika',
  'tomato',
];

describe('guessIngredientName', () => {
  it('is sure of an exact match, prep notes aside', () => {
    expect(guessIngredientName('brown lentils, rinsed', EXISTING)).toEqual({
      name: 'brown lentils',
      sure: true,
    });
    expect(guessIngredientName('extra olive oil (for serving)', EXISTING)).toEqual({
      name: 'olive oil',
      sure: true,
    });
  });

  it('matches plurals to the existing singular', () => {
    expect(guessIngredientName('carrots, diced', EXISTING)).toEqual({ name: 'carrot', sure: true });
    expect(guessIngredientName('ripe tomatoes', EXISTING)).toEqual({ name: 'tomato', sure: false });
  });

  it('guesses a contained name, unsure', () => {
    expect(guessIngredientName('smoked sweet paprika', EXISTING)).toEqual({
      name: 'sweet paprika',
      sure: false,
    });
  });

  it('never matches a different ingredient that ends or starts the same way', () => {
    expect(guessIngredientName('creamy peanut butter', EXISTING)).toEqual({
      name: 'creamy peanut butter',
      sure: false,
    });
    expect(guessIngredientName('chicken stock', EXISTING)).toEqual({
      name: 'chicken stock',
      sure: false,
    });
    expect(guessIngredientName('unsalted butter, softened', EXISTING)).toEqual({
      name: 'butter',
      sure: false,
    });
  });

  it('drops counts and containers', () => {
    expect(candidateName('Two 10-ounce packages fresh ramen noodles')).toBe('ramen noodles');
  });

  it('proposes a new name when none fits', () => {
    expect(guessIngredientName('Fresh Basil Leaves, torn', EXISTING)).toEqual({
      name: 'basil leaves',
      sure: false,
    });
  });

  it('gives up when nothing is left', () => {
    expect(guessIngredientName('to taste', EXISTING)).toEqual({ name: null, sure: false });
  });
});

describe('candidateName', () => {
  it('keeps the ingredient words', () => {
    expect(candidateName('large yellow onion, finely chopped')).toBe('yellow onion');
    expect(candidateName("baker's yeast")).toBe("baker's yeast");
  });
});
