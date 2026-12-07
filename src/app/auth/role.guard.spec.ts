import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { AuthService, RoleState } from './auth.service';
import { adminGuard, afterSignIn, householdGuard } from './role.guard';

function run(guard: typeof adminGuard, signedIn: boolean, url: string, role: RoleState = 'admin') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { signedIn: signal(signedIn), ensureRole: async () => role },
      },
    ],
  });
  return TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  ) as Promise<boolean | UrlTree>;
}

const serialize = (result: boolean | UrlTree) =>
  TestBed.inject(Router).serializeUrl(result as UrlTree);

describe('adminGuard', () => {
  it('lets an admin in', async () => {
    expect(await run(adminGuard, true, '/admin')).toBe(true);
  });

  it('sends anyone signed out to sign in, keeping the page they wanted', async () => {
    expect(serialize(await run(adminGuard, false, '/admin/drafts/abc'))).toBe(
      '/admin/sign-in?next=%2Fadmin%2Fdrafts%2Fabc',
    );
  });

  it('shows a member or a non-member the no-access page', async () => {
    expect(serialize(await run(adminGuard, true, '/admin', 'member'))).toBe(
      '/admin/no-access?reason=admin&next=%2Fadmin',
    );
    expect(serialize(await run(adminGuard, true, '/admin', 'none'))).toBe(
      '/admin/no-access?reason=admin&next=%2Fadmin',
    );
  });

  it('says so when the role couldn’t be checked', async () => {
    expect(serialize(await run(adminGuard, true, '/admin', 'unknown'))).toBe(
      '/admin/no-access?reason=unchecked&next=%2Fadmin',
    );
  });
});

describe('householdGuard', () => {
  it('lets an admin or a member in', async () => {
    expect(await run(householdGuard, true, '/pantry', 'admin')).toBe(true);
    expect(await run(householdGuard, true, '/pantry', 'member')).toBe(true);
  });

  it('keeps out someone in no household', async () => {
    expect(serialize(await run(householdGuard, true, '/pantry', 'none'))).toBe(
      '/admin/no-access?reason=household&next=%2Fpantry',
    );
  });
});

describe('afterSignIn', () => {
  it('returns to the admin page that asked', () => {
    expect(afterSignIn('/admin/drafts/abc')).toBe('/admin/drafts/abc');
    expect(afterSignIn('/admin?tab=x')).toBe('/admin?tab=x');
  });

  it('goes to the drafts list for anything else', () => {
    expect(afterSignIn(undefined)).toBe('/admin');
    expect(afterSignIn('https://elsewhere.example.test/admin')).toBe('/admin');
    expect(afterSignIn('//elsewhere.example.test/admin')).toBe('/admin');
    expect(afterSignIn('/administrator')).toBe('/admin');
    expect(afterSignIn('/admin/sign-in')).toBe('/admin');
    expect(afterSignIn('/admin/no-access?reason=admin')).toBe('/admin');
    expect(afterSignIn('/recipes/x')).toBe('/admin');
  });
});
