import type { DraftRef, PublishedRef } from '../app/import/import-link/import-link.model';
import type { Recipe } from '../app/recipes/recipe.model';
import type { Draft, DraftProgress } from '../app/import/draft-shapes';
import type { PantryName } from '../app/import/draft-review/ingredient-sheet';
import type { DraftListItem } from '../app/import/draft-shapes';

/*
 * Invented examples for the import and refine stories (#61), matching the design boards'
 * own invented examples. Chromatic publishes these: nothing real or personal in here.
 */

export const sharedLink = {
  url: 'https://example.com/recipes/herby-lentil-salad',
  title: 'Herby Brown Lentil Salad',
};

export const lentilSaladDraft: DraftRef = {
  id: 'draft-lentil-salad',
  name: 'Herby Brown Lentil Salad',
  source: 'example.com',
  importedAt: '2026-11-22',
  toFix: 3,
};

export const publishedDal: PublishedRef = {
  name: 'Weeknight Red Lentil Dal',
  slug: 'weeknight-red-lentil-dal',
  publishedAt: '2026-10-12',
};

export const publishedLentilSalad: PublishedRef = {
  name: 'Herby Brown Lentil Salad',
  slug: 'herby-lentil-salad',
  publishedAt: '2026-11-24',
};

export const pastedText = `Summer Lentil Salad
Serves 4
1 cup brown lentils, rinsed
1 small red onion, finely chopped
2 cups cherry tomatoes, halved
Simmer the lentils until tender…`;

/** "Today" in the stories, so relative dates don't change from day to day. */
export const storyToday = new Date(2026, 10, 24, 18, 0);

export const draftList: DraftListItem[] = [
  {
    id: 'draft-lentil-salad',
    name: 'Herby Brown Lentil Salad',
    sourceKind: 'site',
    sourceUrl: 'https://example.com/recipes/herby-lentil-salad',
    createdAt: new Date(2026, 10, 24, 9, 0).toISOString(),
    progress: { left: 6, canPublish: false },
  },
  {
    id: 'draft-miso-noodles',
    name: 'Miso Butter Noodles',
    sourceKind: 'claude-card',
    sourceUrl: 'https://claude.ai/public/artifacts/example',
    createdAt: new Date(2026, 10, 22, 12, 0).toISOString(),
    progress: { left: 0, canPublish: true },
  },
  {
    id: 'draft-gnocchi',
    name: 'Sheet-Pan Gnocchi',
    sourceKind: 'site',
    sourceUrl: 'https://example.org/sheet-pan-gnocchi',
    createdAt: new Date(2026, 10, 20, 12, 0).toISOString(),
    progress: { left: 2, canPublish: false },
  },
  {
    id: 'draft-oats',
    name: 'Overnight Oats',
    sourceKind: 'pasted',
    sourceUrl: null,
    createdAt: new Date(2026, 10, 14, 12, 0).toISOString(),
    progress: { left: 1, canPublish: false },
  },
];

/** The invented lentil salad draft, as the recipe it will publish as. */
export const lentilSaladRecipe: Recipe = {
  slug: 'herby-lentil-salad',
  name: 'Herby Brown Lentil Salad',
  description:
    'Brown lentils, tomatoes and parsley in a sharp mustard dressing. It keeps well for a few days.',
  servings: 4,
  prepMinutes: 15,
  cookMinutes: 20,
  totalMinutes: 35,
  category: 'Salads',
  tags: ['vegetarian', 'make-ahead'],
  ingredients: [
    { qty: 1, unit: 'cup', item: 'brown lentils, rinsed', group: 'For the salad' },
    { qty: 1, unit: 'small', item: 'red onion, finely chopped', group: 'For the salad' },
    { qty: 1, unit: 'large handful', item: 'flat-leaf parsley', group: 'For the salad' },
    { qty: 2, unit: 'cups', item: 'cherry tomatoes, halved', group: 'For the salad' },
    { qty: 3, unit: 'tbsp', item: 'extra-virgin olive oil', group: 'For the dressing' },
    { qty: 1, unit: 'tsp', item: 'Dijon mustard', group: 'For the dressing' },
  ],
  steps: [
    {
      title: 'Cook the lentils',
      text: 'Simmer the lentils in plenty of water until tender but still holding their shape, about 20 minutes. Drain well.',
    },
    { text: "Soak the onion in cold water while the lentils cook, so it's less sharp. Drain." },
    { text: 'Shake the oil, vinegar and mustard in a jar with a big pinch of salt.' },
  ],
  basedOn: 'https://example.com/recipes/herby-lentil-salad',
};

const originalDescription =
  'This hearty lentil salad is bright, herby and perfect for meal prep. It only gets better after a night in the fridge.';
const originalSteps = [
  'Simmer the lentils in plenty of salted water until just tender, about 20 minutes, then drain.',
  'While the lentils cook, soak the chopped onion in cold water for ten minutes to soften its bite, then drain.',
  'Whisk the olive oil, vinegar and mustard together in a large bowl and season generously with salt and pepper.',
  'Add the warm lentils to the dressing and toss so they soak it up.',
  'Fold in the onion, tomatoes and parsley just before serving.',
];

/** The lentil salad as imported, partway through review: some steps rewritten, gaps left. */
export const reviewDraft: Draft = {
  id: 'draft-lentil-salad',
  sourceKind: 'site',
  sourceUrl: 'https://example.com/recipes/herby-lentil-salad',
  basedOn: 'https://example.com/recipes/herby-lentil-salad',
  original: { description: originalDescription, steps: originalSteps },
  content: {
    name: 'Herby Brown Lentil Salad',
    description: originalDescription,
    servings: 4,
    prepMinutes: 15,
    cookMinutes: null,
    totalMinutes: 35,
    category: null,
    tags: ['vegetarian', 'make-ahead'],
    ingredients: [
      {
        qty: 1,
        unit: 'cup',
        item: 'brown lentils, rinsed',
        group: 'For the salad',
        original: '1 cup brown lentils, rinsed',
        ingredientName: 'brown lentils',
        confirmed: true,
      },
      {
        qty: 1,
        unit: 'small',
        item: 'red onion, finely chopped',
        group: 'For the salad',
        original: '1 small red onion, finely chopped',
        ingredientName: 'red onion',
        confirmed: true,
      },
      {
        qty: 1,
        unit: 'large handful',
        item: 'flat-leaf parsley',
        group: 'For the salad',
        original: '1 large handful flat-leaf parsley',
        ingredientName: 'parsley',
        confirmed: false,
      },
      {
        qty: 2,
        unit: 'cups',
        item: 'cherry tomatoes, halved',
        group: 'For the salad',
        original: '2 cups cherry tomatoes, halved',
        ingredientName: 'cherry tomatoes',
        confirmed: true,
      },
      {
        qty: 1,
        unit: 'tsp',
        item: 'Dijon mustard',
        group: 'For the dressing',
        original: '1 tsp Dijon mustard',
        ingredientName: null,
        confirmed: false,
      },
      {
        qty: 3,
        unit: 'tbsp',
        item: 'extra-virgin olive oil',
        group: 'For the dressing',
        original: '3 tbsp extra-virgin olive oil',
        ingredientName: 'olive oil',
        confirmed: true,
      },
    ],
    steps: [
      {
        title: 'Cook the lentils',
        text: 'Simmer the lentils in plenty of water until tender but still holding their shape, about 20 minutes. Drain well.',
        original: originalSteps[0],
        writtenByOwner: false,
      },
      {
        text: "Soak the onion in cold water while the lentils cook, so it's less sharp. Drain.",
        original: originalSteps[1],
        writtenByOwner: false,
      },
      { text: originalSteps[2], original: originalSteps[2], writtenByOwner: false },
      { text: originalSteps[3], original: originalSteps[3], writtenByOwner: false },
      { text: originalSteps[4], original: originalSteps[4], writtenByOwner: false },
    ],
    imagePath: null,
    notes: [],
  },
};

/** What draftProgress says about reviewDraft. */
export const reviewProgress: DraftProgress = {
  mustChange: [
    { kind: 'description' },
    { kind: 'step', index: 2 },
    { kind: 'step', index: 3 },
    { kind: 'step', index: 4 },
  ],
  toConfirm: [
    { kind: 'ingredient', index: 2 },
    { kind: 'ingredient', index: 4 },
  ],
  gaps: [
    { field: 'cookMinutes', required: true },
    { field: 'category', required: false },
  ],
  left: 8,
  canPublish: false,
  blockedReason:
    'Rewrite the description and 3 steps in your own words · 1 ingredient needs a name · Add cook time',
};

/** The same draft with everything done. */
export const readyDraft: Draft = {
  ...reviewDraft,
  content: {
    ...reviewDraft.content,
    description:
      'Brown lentils, tomatoes and parsley in a sharp mustard dressing. It keeps well for a few days.',
    cookMinutes: 20,
    category: 'Salads',
    ingredients: reviewDraft.content.ingredients.map((line) => ({
      ...line,
      ingredientName: line.ingredientName ?? 'dijon mustard',
      confirmed: true,
    })),
    steps: [
      ...reviewDraft.content.steps.slice(0, 2),
      {
        text: 'Shake the oil, vinegar and mustard in a jar with a big pinch of salt.',
        original: originalSteps[2],
        writtenByOwner: false,
      },
      {
        text: 'Toss the lentils with the dressing while they are still warm.',
        original: originalSteps[3],
        writtenByOwner: false,
      },
      {
        text: 'Just before serving, stir through the onion, tomatoes and parsley.',
        original: originalSteps[4],
        writtenByOwner: false,
      },
    ],
  },
};

export const readyProgress: DraftProgress = {
  mustChange: [],
  toConfirm: [],
  gaps: [],
  left: 0,
  canPublish: true,
  blockedReason: null,
};

export const pantryNames: PantryName[] = [
  { name: 'parsley', recipes: 6 },
  { name: 'brown lentils', recipes: 3 },
  { name: 'red onion', recipes: 9 },
  { name: 'olive oil', recipes: 14 },
];

export const knownTags = ['vegetarian', 'make-ahead', 'weeknight'];
