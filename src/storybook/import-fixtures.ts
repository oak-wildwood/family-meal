import type { DraftRef, PublishedRef } from '../app/import/import-link/import-link.model';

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
