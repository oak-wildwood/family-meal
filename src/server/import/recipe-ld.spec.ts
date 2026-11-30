import { extractPhotoUrl, extractRecipe, minutes, servings } from './recipe-ld';

/** An invented recipe page, shaped the way recipe plugins write JSON-LD. */
const page = (ld: unknown, attrs = 'type="application/ld+json"') =>
  `<html><head><title>x</title><script ${attrs}>${JSON.stringify(ld)}</script></head><body></body></html>`;

const RECIPE = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Test Bean Stew',
  description: 'An invented stew of white beans &amp; greens.',
  recipeYield: ['4', '4 bowls'],
  prepTime: 'PT15M',
  cookTime: 'PT1H',
  recipeCategory: ['Dinner', 'Stew'],
  recipeIngredient: ['1 can white beans, drained', '2 cups chopped greens', ' '],
  recipeInstructions: [
    { '@type': 'HowToStep', name: 'Start', text: 'Warm the oil in a pot.' },
    { '@type': 'HowToStep', text: 'Add the beans and greens.', name: 'Add the beans and greens.' },
  ],
};

describe('extractRecipe', () => {
  it('reads a plain Recipe', () => {
    expect(extractRecipe(page(RECIPE))).toEqual({
      name: 'Test Bean Stew',
      description: 'An invented stew of white beans & greens.',
      ingredients: ['1 can white beans, drained', '2 cups chopped greens'],
      steps: [
        { title: 'Start', text: 'Warm the oil in a pot.' },
        { text: 'Add the beans and greens.' },
      ],
      servings: 4,
      prepMinutes: 15,
      cookMinutes: 60,
      totalMinutes: 75,
      category: 'Dinner',
    });
  });

  it('finds the Recipe in a @graph, with @type as an array', () => {
    const graph = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'x' },
        { ...RECIPE, '@type': ['Recipe', 'NewsArticle'] },
      ],
    };
    expect(extractRecipe(page(graph))?.name).toBe('Test Bean Stew');
  });

  it('flattens HowToSections and splits a single instructions string', () => {
    const sections = {
      ...RECIPE,
      recipeInstructions: [
        {
          '@type': 'HowToSection',
          name: 'Stew',
          itemListElement: [
            { '@type': 'HowToStep', text: 'One.' },
            { '@type': 'HowToStep', text: 'Two.' },
          ],
        },
      ],
    };
    expect(extractRecipe(page(sections))?.steps).toEqual([{ text: 'One.' }, { text: 'Two.' }]);
    const one = { ...RECIPE, recipeInstructions: '1. Warm the oil.<br>2. Add the beans.' };
    expect(extractRecipe(page(one))?.steps).toEqual([
      { text: 'Warm the oil.' },
      { text: 'Add the beans.' },
    ]);
  });

  it('skips broken blocks and pages with no recipe', () => {
    expect(
      extractRecipe('<script type="application/ld+json">{not json</script>' + page(RECIPE))?.name,
    ).toBe('Test Bean Stew');
    expect(extractRecipe(page({ '@type': 'Article', name: 'x' }))).toBeNull();
    expect(extractRecipe('<html><body>No data</body></html>')).toBeNull();
    expect(extractRecipe(page({ ...RECIPE, recipeIngredient: [] }))).toBeNull();
  });

  it('accepts single quotes and extra attributes on the script tag', () => {
    expect(extractRecipe(page(RECIPE, "class='yoast' type='application/ld+json'"))?.name).toBe(
      'Test Bean Stew',
    );
  });
});

describe('minutes', () => {
  it('reads ISO 8601 durations', () => {
    expect(minutes('PT15M')).toBe(15);
    expect(minutes('PT1H30M')).toBe(90);
    expect(minutes('P0DT0H20M')).toBe(20);
    expect(minutes('PT90S')).toBe(2);
    expect(minutes('20 minutes')).toBeNull();
    expect(minutes('P')).toBeNull();
    expect(minutes(undefined)).toBeNull();
  });
});

describe('servings', () => {
  it('takes the first whole number', () => {
    expect(servings('Serves 4-6')).toBe(4);
    expect(servings(6)).toBe(6);
    expect(servings(['', '2 people'])).toBe(2);
    expect(servings('a crowd')).toBeNull();
  });
});

describe('extractPhotoUrl', () => {
  const at = 'https://recipes.example.test/stew/';
  const withImage = (image: unknown) => page({ ...RECIPE, image });

  it('reads a URL, a list of URLs, or ImageObjects, resolved against the page', () => {
    expect(extractPhotoUrl(withImage('/img/stew.jpg'), at)).toBe(
      'https://recipes.example.test/img/stew.jpg',
    );
    expect(
      extractPhotoUrl(
        withImage([
          'https://cdn.example.test/stew-225x225.jpg',
          'https://cdn.example.test/stew.jpg',
        ]),
        at,
      ),
    ).toBe('https://cdn.example.test/stew.jpg');
    expect(
      extractPhotoUrl(
        withImage([
          { '@type': 'ImageObject', url: 'https://cdn.example.test/small.jpg', width: 300 },
          { '@type': 'ImageObject', url: 'https://cdn.example.test/large.jpg', width: 1200 },
        ]),
        at,
      ),
    ).toBe('https://cdn.example.test/large.jpg');
  });

  it('follows an @id reference into the @graph', () => {
    const graph = {
      '@graph': [
        {
          '@type': 'ImageObject',
          '@id': `${at}#primaryimage`,
          contentUrl: 'https://cdn.example.test/hero.webp',
        },
        { ...RECIPE, image: { '@id': `${at}#primaryimage` } },
      ],
    };
    expect(extractPhotoUrl(page(graph), at)).toBe('https://cdn.example.test/hero.webp');
  });

  it('falls back to og:image, in either attribute order', () => {
    const og =
      '<meta content="https://cdn.example.test/og.jpg?w=1200&amp;h=630" property="og:image">';
    expect(extractPhotoUrl(`<head>${og}</head>${page(RECIPE)}`, at)).toBe(
      'https://cdn.example.test/og.jpg?w=1200&h=630',
    );
    expect(extractPhotoUrl('<meta name="twitter:image" content="/t.png">', at)).toBe(
      'https://recipes.example.test/t.png',
    );
  });

  it('ignores anything that is not an http(s) URL', () => {
    expect(extractPhotoUrl(withImage('data:image/png;base64,AAAA'), at)).toBeNull();
    expect(extractPhotoUrl(page(RECIPE), at)).toBeNull();
  });
});
