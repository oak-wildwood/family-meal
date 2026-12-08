import { InjectionToken, inject, isDevMode } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';

/** The admin app's own paths. */
export const ADMIN_PATH = /^\/admin(\/|\?|#|$)/;

/** The household app's dev server (`npm run start:admin`) and the site's (`npm start`). */
const ADMIN_DEV_PORT = '4300';
const SITE_DEV_ORIGIN = 'http://localhost:4200';

/**
 * Where the recipe site is: this origin in production, where both apps are served together.
 * Under `npm run start:admin` the admin dev server answers every path with this app, so a
 * link out would only load it again; there the site is its own dev server.
 */
export const SITE_BASE = new InjectionToken<string>('SITE_BASE', {
  providedIn: 'root',
  factory: () =>
    isDevMode() && inject(DOCUMENT).location.port === ADMIN_DEV_PORT ? SITE_DEV_ORIGIN : '',
});

/**
 * Any path outside `/admin` belongs to the recipe site (ADR 0008), a different app: a link
 * like "Open recipe" (`/recipes/x`) leaves with a full page load instead of a router
 * navigation, which this app has no page for. An unknown `/admin/…` path goes to the app's
 * home, `/admin`.
 */
export const leaveApp: CanActivateFn = (_route, state) => {
  if (ADMIN_PATH.test(state.url)) return inject(Router).parseUrl('/admin');
  inject(DOCUMENT).location.assign(inject(SITE_BASE) + state.url);
  return false;
};
