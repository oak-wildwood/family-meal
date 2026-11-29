import { ownRecipePath, readShare } from './shared-link';

describe('readShare', () => {
  it('uses the url param when the sharing app fills it', () => {
    expect(readShare({ url: 'https://example.test/soup', title: 'Soup' })).toEqual({
      url: 'https://example.test/soup',
      title: 'Soup',
    });
  });

  it('finds the link inside text, as many Android apps send it', () => {
    expect(readShare({ text: 'Weeknight Lentil Soup https://example.test/lentils' })).toEqual({
      url: 'https://example.test/lentils',
      title: 'Weeknight Lentil Soup',
    });
  });

  it('drops punctuation that ends a sentence after the link', () => {
    expect(readShare({ text: 'Try this (https://example.test/a).' }).url).toBe(
      'https://example.test/a',
    );
  });

  it('labels a link in text without the brackets and punctuation around it', () => {
    expect(readShare({ text: 'Try this (https://example.test/a).' }).title).toBe('Try this');
    expect(readShare({ text: 'Lentil Soup: https://example.test/l' }).title).toBe('Lentil Soup');
  });

  it('returns no link for text without one', () => {
    expect(readShare({ text: 'just some words' })).toEqual({ url: null, title: 'just some words' });
  });

  it('ignores links that are not http(s)', () => {
    expect(readShare({ url: 'javascript:alert(1)' }).url).toBeNull();
  });

  it('returns nothing for an empty share', () => {
    expect(readShare({})).toEqual({ url: null, title: null });
  });
});

describe('ownRecipePath', () => {
  const origins = ['https://family.example.test'];

  it('maps this site recipe and cook mode links to in-app paths', () => {
    expect(ownRecipePath('https://family.example.test/recipes/lentil-soup/', origins)).toBe(
      '/recipes/lentil-soup',
    );
    expect(ownRecipePath('https://family.example.test/recipes/lentil-soup/cook', origins)).toBe(
      '/recipes/lentil-soup/cook',
    );
  });

  it('leaves other sites and other pages alone', () => {
    expect(ownRecipePath('https://other.example.test/recipes/lentil-soup', origins)).toBeNull();
    expect(ownRecipePath('https://family.example.test/', origins)).toBeNull();
    expect(ownRecipePath('not a url', origins)).toBeNull();
  });
});
