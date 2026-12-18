import { draftToRecipe } from './draft-recipe';
import { Draft } from '@shared/drafts/draft.model';

const DRAFT: Draft = {
  id: 'draft-1',
  sourceKind: 'site',
  sourceUrl: 'https://recipes.example.test/pilaf',
  basedOn: 'https://recipes.example.test/pilaf',
  original: {},
  content: {
    name: ' Test Pilaf ',
    description: 'Rice toasted in butter, then simmered.',
    servings: 4,
    prepMinutes: 5,
    cookMinutes: null,
    totalMinutes: 25,
    category: ' ',
    tags: ['side'],
    ingredients: [
      {
        qty: 1,
        unit: ' cup ',
        item: 'test rice ',
        group: '',
        original: '1 cup test rice',
        ingredientName: 'rice',
        confirmed: true,
      },
      { item: 'salt', original: 'salt', ingredientName: 'salt', confirmed: true },
    ],
    steps: [
      {
        title: ' ',
        text: 'Toast the rice. ',
        original: null,
        writtenByOwner: false,
        timerMinutes: 3,
      },
    ],
    imagePath: 'test-pilaf.jpg',
    notes: [],
  },
  publishedSlug: null,
  createdAt: '2026-11-29T10:00:00Z',
  updatedAt: '2026-11-29T10:00:00Z',
};

describe('draftToRecipe', () => {
  it('builds the recipe publish_draft would write, trimmed, empty fields dropped', () => {
    const recipe = draftToRecipe(DRAFT, 'test-pilaf', 'https://project.example.test');
    expect(recipe).toEqual({
      slug: 'test-pilaf',
      name: 'Test Pilaf',
      description: 'Rice toasted in butter, then simmered.',
      servings: 4,
      prepMinutes: 5,
      cookMinutes: 0,
      totalMinutes: 25,
      tags: ['side'],
      ingredients: [{ qty: 1, unit: 'cup', item: 'test rice' }, { item: 'salt' }],
      steps: [{ text: 'Toast the rice.', timerMinutes: 3 }],
      image: 'https://project.example.test/storage/v1/object/public/recipe-photos/test-pilaf.jpg',
      basedOn: 'https://recipes.example.test/pilaf',
    });
  });

  it('carries step names, scale rules and the vessel as publish stores them', () => {
    const content = {
      ...DRAFT.content,
      ingredients: [
        { ...DRAFT.content.ingredients[0], key: 'rice', scale: 'linear' as const },
        { ...DRAFT.content.ingredients[1], key: 'salt', scale: { min: 0.5 } },
        {
          item: 'bay leaf',
          original: 'bay leaf',
          ingredientName: null,
          confirmed: true,
          scale: 'whole' as const,
        },
      ],
      vessel: { kind: 'pan' as const, size: ' 9x13 ' },
    };
    const recipe = draftToRecipe(
      { ...DRAFT, content },
      'test-pilaf',
      'https://project.example.test',
    );
    expect(recipe.ingredients).toEqual([
      { qty: 1, unit: 'cup', item: 'test rice', key: 'rice' },
      { item: 'salt', key: 'salt', scale: { min: 0.5 } },
      { item: 'bay leaf', scale: 'whole' },
    ]);
    expect(recipe.vessel).toEqual({ kind: 'pan', size: '9x13' });
  });

  it('drops a pan with no size, as publish does', () => {
    const content = { ...DRAFT.content, vessel: { kind: 'pan' as const, size: '  ' } };
    expect(
      draftToRecipe({ ...DRAFT, content }, 's', 'https://p.example.test').vessel,
    ).toBeUndefined();
  });
});
