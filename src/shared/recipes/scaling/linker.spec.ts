import { Ingredient } from '../recipe.model';
import { assignKeys, findMismatches, linkRecipe } from './linker';
import { stepText } from './scale-recipe';

const lines: Ingredient[] = [
  { qty: 2, unit: 'tablespoons', item: 'butter, divided' },
  { qty: 1.5, unit: 'cups', item: 'brown sugar, packed' },
  { qty: 1, unit: 'teaspoon', item: 'kosher salt, divided' },
  { qty: 4, unit: 'cups', item: 'stock, warm' },
  { qty: 1, unit: 'pound', item: 'ground beef' },
  { qty: 2, item: 'large eggs' },
];

const link = (text: string) => linkRecipe({ ingredients: lines, steps: [{ text }] });

describe('assignKeys', () => {
  it('uses the last word of the name, or the whole name when shared', () => {
    const keys = assignKeys([
      { qty: 1, item: 'brown sugar' },
      { qty: 1, item: 'white sugar' },
      { qty: 1, item: 'butter, melted' },
      { qty: 1, item: 'butter, cold' },
      { qty: 1, item: 'Fresh thyme' },
      { qty: 1, item: 'crème fraîche', key: 'kept' },
    ]).map((l) => l.key);
    expect(keys).toEqual(['brown-sugar', 'white-sugar', 'butter', 'butter-2', 'thyme', 'kept']);
  });
});

describe('linkRecipe', () => {
  it('links an amount to the line it names, as a part when it is less', () => {
    const r = link('Melt 1 tablespoon of the butter, then add 1 1/2 cups brown sugar.');
    expect(r.steps[0].text).toBe('Melt {butter*1/2} of the butter, then add {sugar} brown sugar.');
    expect(r.findings.map((f) => f.kind)).toEqual(['linked', 'linked']);
  });

  it('picks the nearest name when two follow', () => {
    const both: Ingredient[] = [
      { qty: 2, unit: 'tablespoons', item: 'butter, divided' },
      { qty: 1, unit: 'tablespoon', item: 'olive oil' },
    ];
    const r = linkRecipe({
      ingredients: both,
      steps: [{ text: 'Add 1 tablespoon of the butter and the olive oil.' }],
    });
    expect(r.steps[0].text).toBe('Add {butter*1/2} of the butter and the olive oil.');
  });

  it('reads the result back as the same words at 1x', () => {
    const r = link('Toss with 1 teaspoon kosher salt.');
    expect(r.steps[0].text).toBe('Toss with {salt} kosher salt.');
    expect(stepText(r.steps[0], r.ingredients)).toBe('Toss with 1 teaspoon kosher salt.');
  });

  it('makes an amount naming no line scale on its own', () => {
    expect(link('Ladle in about 1 cup of hot water.').steps[0].text).toBe(
      'Ladle in {~1 cup} of hot water.',
    );
    expect(link('Save 1/2 cup pasta water.').steps[0].text).toBe('Save {1/2 cup} pasta water.');
  });

  it('links across units of one kind', () => {
    expect(link('Ladle in 1 cup of the stock.').steps[0].text).toBe(
      'Ladle in {stock*1/4} of the stock.',
    );
    expect(link('Brown 8 ounces of ground beef.').steps[0].text).toBe(
      'Brown {beef*1/2} of ground beef.',
    );
  });

  it('reports a step that asks for more than the list has', () => {
    const r = link('Brown 2 pounds ground beef.');
    expect(r.steps[0].text).toBe('Brown 2 pounds ground beef.');
    expect(r.findings).toEqual([
      { step: 0, phrase: '2 pounds', kind: 'mismatch', key: 'beef', listed: '1 pound' },
    ]);
  });

  it('leaves times, temperatures, sizes, counts and pots alone', () => {
    const text =
      'Heat to 350°F in a 6 qt pot or a 2-quart saucepan. Cut 1/8 inch thick, whisk 2 eggs, and cook 30 seconds in a 9x13 pan.';
    expect(link(text).steps[0].text).toBe(text);
  });

  it('still reads an amount followed by where it goes', () => {
    expect(link('Pour 4 cups stock into the pot.').steps[0].text).toBe(
      'Pour {stock} stock into the pot.',
    );
    expect(findMismatches(lines, [{ text: 'Add 6 cups to the pot.' }])).toEqual([]);
    expect(findMismatches(lines, [{ text: 'Add 6 cups stock to the pot.' }])).toHaveLength(1);
  });

  it('changes nothing on a second run', () => {
    const once = link('Melt 1 tablespoon of the butter.');
    const twice = linkRecipe(once);
    expect(twice.steps[0].text).toBe(once.steps[0].text);
  });
});

describe('findMismatches', () => {
  it('finds only mismatches', () => {
    expect(
      findMismatches(lines, [{ text: 'Melt 1 tablespoon butter.' }, { text: 'Add 6 cups stock.' }]),
    ).toEqual([{ step: 1, phrase: '6 cups', kind: 'mismatch', key: 'stock', listed: '4 cups' }]);
  });
});
