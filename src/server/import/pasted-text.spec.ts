import { parsePastedRecipe, readMinutes, shortenIngredientLines } from './pasted-text';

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

/** The shape of the text copied from a Claude recipe card (invented recipe). */
const CARD = `Test Oat Bars
Content is user-generated and unverified.

1


example.com
recipes.example.org
Test Oat Bars

Chewy invented oat bars for a 9x13 pan.


16

servings



Start cooking
Ingredients
3/4 cup butter, melted (12 Tbsp, ~170 g)
1 1/2 cups rolled oats (~135 g)
1/3 cup honey
Steps
1
Prep the pan: Heat the oven to 350°F. Melt 3/4 cup butter, melted (12 Tbsp, ~170 g). (5 minutes

05:00
)
2
Mix: Stir 1 1/2 cups rolled oats (~135 g) and 1/3 cup honey into the butter.
3
Bake until golden 20-25 minutes

25:00
, then cool in the pan.
Notes

Keeps for three days.

Results from the web
example.com
`;

describe('parsePastedRecipe on a Claude card', () => {
  it('reads servings, numbered steps, titles and timers', () => {
    expect(parsePastedRecipe(CARD)).toEqual({
      name: 'Test Oat Bars',
      description: 'Chewy invented oat bars for a 9x13 pan.',
      ingredients: [
        '3/4 cup butter, melted (12 Tbsp, ~170 g)',
        '1 1/2 cups rolled oats (~135 g)',
        '1/3 cup honey',
      ],
      steps: [
        {
          title: 'Prep the pan',
          text: 'Heat the oven to 350°F. Melt the butter. (5 minutes)',
        },
        { title: 'Mix', text: 'Stir the rolled oats and the honey into the butter.' },
        { text: 'Bake until golden 20-25 minutes, then cool in the pan.' },
      ],
      servings: 16,
      prepMinutes: null,
      // The card's two countdowns, 05:00 and 25:00.
      cookMinutes: 30,
      totalMinutes: null,
      category: null,
    });
  });
});

/** The shape of a Claude card's text copied from its share sheet (invented recipe). */
const LISTED_CARD = `Test Noodle Soup

Serves 2

A quick invented noodle soup, about 20 minutes.

INGREDIENTS
• 2 cups test broth
• 1 bunch test greens

STEPS
1. Warm broth
    Bring 2 cups test broth to a simmer. ⏱ 5m
2. Prep greens
    Trim 1 bunch test greens and rinse well.
3. Serve hot.
4. Toast seeds
    Meanwhile, toast the test seeds in a dry pan. ⏱ 3m 30s
5. Ladle into bowls
    and add the greens.
6. Finish
`;

describe('parsePastedRecipe on a Claude card copied from its share sheet', () => {
  it('reads each numbered heading as the title of the text under it', () => {
    expect(parsePastedRecipe(LISTED_CARD)?.steps).toEqual([
      { title: 'Warm broth', text: 'Bring the test broth to a simmer.' },
      { title: 'Prep greens', text: 'Trim the test greens and rinse well.' },
      { text: 'Serve hot.' },
      { title: 'Toast seeds', text: 'Meanwhile, toast the test seeds in a dry pan.' },
      { text: 'Ladle into bowls and add the greens.' },
      { text: 'Finish' },
    ]);
  });

  it('reads the total from the description and the cook time from step timers', () => {
    // The "Meanwhile" step's timer runs alongside another step, so it adds no time.
    expect(parsePastedRecipe(LISTED_CARD)).toEqual(
      expect.objectContaining({ prepMinutes: 15, cookMinutes: 5, totalMinutes: 20 }),
    );
  });

  it("takes no total from one step's time in the description", () => {
    const card = LISTED_CARD.replace(
      'A quick invented noodle soup, about 20 minutes.',
      'Simmered for about 10 minutes until thick. Serve hot.',
    );
    expect(parsePastedRecipe(card)).toEqual(
      expect.objectContaining({ prepMinutes: null, cookMinutes: 5, totalMinutes: null }),
    );
  });

  it('uses an explicit total, and no timers that add up past it', () => {
    const withTotal = (total: string) =>
      LISTED_CARD.replace('Serves 2', `Serves 2\nTotal time: ${total}`);
    expect(parsePastedRecipe(withTotal('30 minutes'))).toEqual(
      expect.objectContaining({ prepMinutes: 25, cookMinutes: 5, totalMinutes: 30 }),
    );
    expect(parsePastedRecipe(withTotal('4 minutes'))).toEqual(
      expect.objectContaining({ prepMinutes: null, cookMinutes: null, totalMinutes: 4 }),
    );
  });
});

/** A Claude card with its times and servings on one line, then repeated in the notes. */
const FACTS_CARD = `Test Pepper Rice
Prep: 15 min | Cook: 1 hr 10 min | Total: 1 hr 25 min | Servings: 2. Invented peppers in a test sauce. No oven needed.

INGREDIENTS
• 1 cup test rice

STEPS
1. Start the rice: Simmer 1 cup test rice for 9 minutes.

NOTES
Prep time: 15 min. Cook time: 70 min. Total time: 85 min. Servings: 2. Rinse the rice first.`;

describe('parsePastedRecipe on a Claude card with its times on one line', () => {
  const intro = (line: string) =>
    parsePastedRecipe(`Test Toast\n${line}\nIngredients\n1 slice test bread\nSteps\n1. Toast it.`);

  it('reads every time, the servings and the description after them', () => {
    expect(parsePastedRecipe(FACTS_CARD)).toEqual({
      name: 'Test Pepper Rice',
      description: 'Invented peppers in a test sauce. No oven needed.',
      ingredients: ['1 cup test rice'],
      steps: [{ title: 'Start the rice', text: 'Simmer the test rice for 9 minutes.' }],
      servings: 2,
      prepMinutes: 15,
      cookMinutes: 70,
      totalMinutes: 85,
      category: null,
    });
  });

  it('reads the times from the notes when the card has them only there', () => {
    const card = FACTS_CARD.replace(/^Prep: .*Servings: 2\. /m, '');
    expect(parsePastedRecipe(card)).toEqual(
      expect.objectContaining({
        servings: 2,
        prepMinutes: 15,
        cookMinutes: 70,
        totalMinutes: 85,
      }),
    );
  });

  it('keeps the times at the top over different ones in the notes', () => {
    const card = FACTS_CARD.replace('Cook time: 70 min', 'Cook time: 5 min');
    expect(parsePastedRecipe(card)?.cookMinutes).toBe(70);
  });

  it('reads other separators, and "1 hr. 15 min" as one time', () => {
    const facts = { servings: 4, prepMinutes: 10, cookMinutes: 75, totalMinutes: 85 };
    for (const line of [
      'Prep 10 min · Cook 1 hr. 15 min. · Serves 4',
      'Prep 10 min, cook 1 hr 15 min, serves 4',
      'Serves 4 • Prep time: 10 minutes • Cook time: 75 minutes',
    ]) {
      expect(intro(line)).toEqual(expect.objectContaining({ ...facts, description: null }));
    }
  });

  it('parts a fact from a number after its period', () => {
    expect(intro('Prep: 1 hr. 2 servings. 30 minute test toast.')).toEqual(
      expect.objectContaining({
        prepMinutes: 60,
        servings: 2,
        description: '30 minute test toast.',
      }),
    );
  });

  it('keeps the first servings over a later count on its own line', () => {
    expect(intro('Servings: 2\n4\nservings')?.servings).toBe(2);
  });

  it('takes no time from a sentence that starts with "Cook"', () => {
    const line = 'Cook 5 minutes longer for a darker toast.';
    expect(intro(line)).toEqual(expect.objectContaining({ cookMinutes: null, description: line }));
  });
});

describe('parsePastedRecipe on a plain numbered recipe', () => {
  const recipe = (steps: string) =>
    parsePastedRecipe(`Test Toast\nIngredients\n1 slice test bread\nSteps\n${steps}`)?.steps;

  it('reads one step per numbered line', () => {
    expect(recipe('1. Toast the bread.\n2. Butter it.')).toEqual([
      { text: 'Toast the bread.' },
      { text: 'Butter it.' },
    ]);
  });

  it('joins a wrapped step without taking a title from a full instruction', () => {
    expect(recipe('1. Preheat the oven to 400°F\nLine a baking sheet.\n2. Bake.')).toEqual([
      { text: 'Preheat the oven to 400°F Line a baking sheet.' },
      { text: 'Bake.' },
    ]);
  });

  it('takes no title from a line that runs on, and joins a sub-list without bullets', () => {
    expect(recipe('1. Toss the noodles with\nParmesan and pepper.')).toEqual([
      { text: 'Toss the noodles with Parmesan and pepper.' },
    ]);
    expect(recipe('1. Make the sauce\n- Whisk the soy sauce\n- Add honey')).toEqual([
      { title: 'Make the sauce', text: 'Whisk the soy sauce Add honey' },
    ]);
  });

  it('reads "Step 2:" and "2)" but not an amount, and drops a timer', () => {
    expect(recipe('Step 1: Toast\nToast the bread. ⏱ 1h 2m 30s\n2) Butter it.')).toEqual([
      { title: 'Toast', text: 'Toast the bread.' },
      { text: 'Butter it.' },
    ]);
    expect(recipe('1. Mix\n2.5 cups test water go in.')).toEqual([
      { text: 'Mix 2.5 cups test water go in.' },
    ]);
  });

  it('reads a number on its own line, or with no space after it', () => {
    expect(recipe('1.\nToast the bread.\n2.Butter it.')).toEqual([
      { text: 'Toast the bread.' },
      { text: 'Butter it.' },
    ]);
  });
});

describe('shortenIngredientLines', () => {
  it('leaves a step alone when it names no whole ingredient line', () => {
    expect(shortenIngredientLines('Melt the butter.', ['1 cup butter'])).toBe('Melt the butter.');
  });

  it('skips a match inside a longer amount', () => {
    expect(shortenIngredientLines('Add 1 1/2 cup sugar.', ['1/2 cup sugar'])).toBe(
      'Add 1 1/2 cup sugar.',
    );
  });

  it('keeps a sentence capitalized and never doubles "the"', () => {
    expect(shortenIngredientLines('1/3 cup honey goes in last.', ['1/3 cup honey'])).toBe(
      'The honey goes in last.',
    );
    expect(shortenIngredientLines('Stir. The 1/3 cup honey goes in.', ['1/3 cup honey'])).toBe(
      'Stir. The honey goes in.',
    );
  });
});

describe('readMinutes', () => {
  it('reads hours and minutes', () => {
    expect(readMinutes('1 hour 15 min')).toBe(75);
    expect(readMinutes('1.5 hrs')).toBe(90);
    expect(readMinutes('soon')).toBeNull();
  });
});
