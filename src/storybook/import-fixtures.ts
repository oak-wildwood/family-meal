import type { DraftRef, PublishedRef } from '../app/import/import-link/import-link.model';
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
