import { InjectionToken } from '@angular/core';

/**
 * Absolute origin for URLs that leave the site (the JSON-LD `image`). An
 * importer fetching server-side has nothing to resolve a relative URL against.
 */
/** The deployed site. */
export const DEFAULT_SITE_ORIGIN = 'https://family-meal-ten.vercel.app';

export const SITE_ORIGIN = new InjectionToken<string>('SITE_ORIGIN', {
  providedIn: 'root',
  factory: () => DEFAULT_SITE_ORIGIN,
});
