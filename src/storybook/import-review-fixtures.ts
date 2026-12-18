import type { PantryName } from '../../admin/src/app/import/draft-review/ingredient-sheet';
import { progressOf } from '@shared/drafts/draft-progress';
import type { Draft, DraftProgress } from '@shared/drafts/draft.model';

/*
 * Invented drafts for the draft review stories (#61), matching the design board's own
 * invented examples. Chromatic publishes these: nothing real or personal in here.
 */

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
  publishedSlug: null,
  createdAt: '2026-11-24T17:00:00.000Z',
  updatedAt: '2026-11-24T17:20:00.000Z',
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
      {
        qty: 1,
        unit: 'tbsp',
        item: 'red wine vinegar',
        group: 'For the dressing',
        original: '1 tbsp red wine vinegar',
        ingredientName: 'red wine vinegar',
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
      {
        text: originalSteps[2],
        original: originalSteps[2],
        writtenByOwner: false,
      },
      {
        text: originalSteps[3],
        original: originalSteps[3],
        writtenByOwner: false,
      },
      {
        text: originalSteps[4],
        original: originalSteps[4],
        writtenByOwner: false,
      },
    ],
    imagePath: null,
    notes: [],
  },
};

/** What draftProgress says about reviewDraft. */
export const reviewProgress: DraftProgress = progressOf(reviewDraft);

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

export const readyProgress: DraftProgress = progressOf(readyDraft);

/** Ready, except a step asks for 2 cups of lentils while the list has 1 cup. */
export const amountsDraft: Draft = {
  ...readyDraft,
  content: {
    ...readyDraft.content,
    steps: readyDraft.content.steps.map((step, i) =>
      i === 0
        ? { ...step, text: 'Simmer 2 cups brown lentils in plenty of water until just tender.' }
        : step,
    ),
  },
};

export const amountsProgress: DraftProgress = progressOf(amountsDraft);

export const pantryNames: PantryName[] = [
  { name: 'parsley', recipes: 6 },
  { name: 'brown lentils', recipes: 3 },
  { name: 'red onion', recipes: 9 },
  { name: 'olive oil', recipes: 14 },
];

export const knownTags = ['vegetarian', 'make-ahead', 'weeknight'];

/** The draft as it opens when the import found every time and guessed every name: only rewrites and guesses left. */
export const openedDraft: Draft = {
  ...reviewDraft,
  content: {
    ...reviewDraft.content,
    cookMinutes: 20,
    category: 'Salads',
    ingredients: reviewDraft.content.ingredients.map((line) => ({
      ...line,
      ingredientName: line.ingredientName ?? 'dijon mustard',
    })),
  },
};

export const openedProgress: DraftProgress = progressOf(openedDraft);
