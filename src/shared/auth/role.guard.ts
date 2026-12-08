import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService, RoleState } from './auth.service';

/** Where admin and household pages send someone who isn't signed in. */
export const SIGN_IN_PATH = '/admin/sign-in';
/** Where they send someone signed in without the role the page needs. */
export const NO_ACCESS_PATH = '/admin/no-access';

/** Why the no-access page was shown. */
export type NoAccessReason = 'admin' | 'household' | 'unchecked';

/**
 * Lets an admin into `/admin/**` (ADR 0007). Signed out, it sends you to sign in, with the
 * page you wanted kept in `next`; signed in without the role, to the no-access page.
 * Row-level security is what protects the data; this only spares a page of errors.
 */
export const adminGuard: CanActivateFn = (_route, state) =>
  guard(state.url, (role) => role === 'admin', 'admin');

/** Lets an admin or a member into the household app (`/admin`: the plan, pantry and groceries). */
export const householdGuard: CanActivateFn = (_route, state) =>
  guard(state.url, (role) => role === 'admin' || role === 'member', 'household');

async function guard(
  url: string,
  allowed: (role: RoleState) => boolean,
  need: NoAccessReason,
): Promise<boolean | UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.signedIn()) return router.createUrlTree([SIGN_IN_PATH], { queryParams: { next: url } });
  const role = await auth.ensureRole();
  if (allowed(role)) return true;
  return router.createUrlTree([NO_ACCESS_PATH], {
    queryParams: { reason: role === 'unknown' ? 'unchecked' : need, next: url },
  });
}

/**
 * The page to open after signing in: `next` when it is one of this site's own admin
 * pages, so a crafted link can't send you somewhere else.
 */
export function afterSignIn(next: string | null | undefined): string {
  return next &&
    /^\/admin(\/|\?|$)/.test(next) &&
    !next.startsWith(SIGN_IN_PATH) &&
    !next.startsWith(NO_ACCESS_PATH)
    ? next
    : '/admin';
}
