import type { PublishedRef } from '../app/import/import-link/import-link.model';
import type { Recipe } from '../app/recipes/recipe.model';
import type { DraftProgress, DraftSummary } from '../app/drafts/draft.model';

/*
 * Invented examples for the import and refine stories (#61), matching the design boards'
 * own invented examples. Chromatic publishes these: nothing real or personal in here.
 */

export const sharedLink = {
  url: 'https://example.com/recipes/herby-lentil-salad',
  title: 'Herby Brown Lentil Salad',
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

/** Progress with `left` ingredient lines still to confirm, for the drafts list rows. */
function ingredientsLeft(left: number): DraftProgress {
  return {
    copied: [],
    empty: [],
    toConfirm: Array.from({ length: left }, (_, index) => ({ kind: 'ingredient' as const, index })),
    gaps: [],
    left,
    canPublish: left === 0,
    blockedReason: left ? `Confirm ${left} ${left === 1 ? 'ingredient' : 'ingredients'}` : null,
  };
}

export const draftList: DraftSummary[] = [
  {
    id: 'draft-lentil-salad',
    name: 'Herby Brown Lentil Salad',
    sourceKind: 'site',
    sourceUrl: 'https://example.com/recipes/herby-lentil-salad',
    createdAt: new Date(2026, 10, 24, 9, 0).toISOString(),
    progress: ingredientsLeft(6),
  },
  {
    id: 'draft-miso-noodles',
    name: 'Miso Butter Noodles',
    sourceKind: 'claude-card',
    sourceUrl: 'https://claude.ai/public/artifacts/example',
    createdAt: new Date(2026, 10, 22, 12, 0).toISOString(),
    progress: ingredientsLeft(0),
  },
  {
    id: 'draft-gnocchi',
    name: 'Sheet-Pan Gnocchi',
    sourceKind: 'site',
    sourceUrl: 'https://example.org/sheet-pan-gnocchi',
    createdAt: new Date(2026, 10, 20, 12, 0).toISOString(),
    progress: ingredientsLeft(2),
  },
  {
    id: 'draft-oats',
    name: 'Overnight Oats',
    sourceKind: 'pasted',
    sourceUrl: null,
    createdAt: new Date(2026, 10, 14, 12, 0).toISOString(),
    progress: ingredientsLeft(1),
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
    { qty: 1, unit: 'tbsp', item: 'red wine vinegar', group: 'For the dressing' },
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

/** The draft that already exists for the shared link (import state 7). */
export const lentilSaladDraft: DraftSummary = {
  ...draftList[0],
  createdAt: new Date(2026, 10, 22, 12, 0).toISOString(),
  progress: ingredientsLeft(3),
};
