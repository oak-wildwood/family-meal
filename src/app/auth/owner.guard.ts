import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Where owner pages send someone who isn't signed in. */
export const SIGN_IN_PATH = '/admin/sign-in';

/**
 * Lets the owner into `/admin/**` and sends anyone else to sign in, with the page
 * they wanted kept in `next`. Row-level security is what protects the drafts; this
 * only spares the owner a page of errors.
 */
export const ownerGuard: CanActivateFn = (_route, state) => {
  if (inject(AuthService).signedIn()) return true;
  return inject(Router).createUrlTree([SIGN_IN_PATH], { queryParams: { next: state.url } });
};

/**
 * The page to open after signing in: `next` when it is one of this site's own owner
 * pages, so a crafted link can't send the owner somewhere else.
 */
export function afterSignIn(next: string | null | undefined): string {
  return next && /^\/admin(\/|\?|$)/.test(next) && !next.startsWith(SIGN_IN_PATH) ? next : '/admin';
}
