import { parsePastedRecipe, readMinutes } from './pasted-text';

const TEXT = `Test Tomato Rice
A quick invented rice dish.
Serves 4
Prep time: 10 minutes
Cook time: 25 min

Ingredients
- 1 cup rice
For the topping:
• 2 tomatoes, chopped

Method
1. Rinse the rice.
2) Simmer it with the tomatoes.

Notes
Keeps for two days.`;

describe('parsePastedRecipe', () => {
  it('reads the name, sections, servings and times', () => {
    expect(parsePastedRecipe(TEXT)).toEqual({
      name: 'Test Tomato Rice',
      description: 'A quick invented rice dish.',
      ingredients: ['1 cup rice', '2 tomatoes, chopped'],
      steps: [{ text: 'Rinse the rice.' }, { text: 'Simmer it with the tomatoes.' }],
      servings: 4,
      prepMinutes: 10,
      cookMinutes: 25,
      totalMinutes: 35,
      category: null,
    });
  });

  it('answers null when there are no sections to read', () => {
    expect(parsePastedRecipe('Just a sentence about soup.')).toBeNull();
    expect(parsePastedRecipe('Soup\nIngredients\n1 cup water')).toBeNull();
  });
});

describe('readMinutes', () => {
  it('reads hours and minutes', () => {
    expect(readMinutes('1 hour 15 min')).toBe(75);
    expect(readMinutes('1.5 hrs')).toBe(90);
    expect(readMinutes('soon')).toBeNull();
  });
});
