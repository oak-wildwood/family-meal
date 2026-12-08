import { inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';

/** The admin app's own paths. */
export const ADMIN_PATH = /^\/admin(\/|\?|#|$)/;

/**
 * Any path outside `/admin` belongs to the recipe site (ADR 0008), a different app: a link
 * like "Open recipe" (`/recipes/x`) leaves with a full page load instead of a router
 * navigation, which this app has no page for. An unknown `/admin/…` path goes to the plan.
 */
export const leaveApp: CanActivateFn = (_route, state) => {
  if (ADMIN_PATH.test(state.url)) return inject(Router).parseUrl('/admin');
  inject(DOCUMENT).location.assign(state.url);
  return false;
};
