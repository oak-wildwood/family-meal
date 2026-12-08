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
});
