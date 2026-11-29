import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { AuthService } from './auth.service';
import { afterSignIn, ownerGuard } from './owner.guard';

function run(signedIn: boolean, url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { signedIn: signal(signedIn) } },
    ],
  });
  return TestBed.runInInjectionContext(() =>
    ownerGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
}

describe('ownerGuard', () => {
  it('lets the owner in', () => {
    expect(run(true, '/admin')).toBe(true);
  });

  it('sends anyone else to sign in, keeping the page they wanted', () => {
    const result = run(false, '/admin/drafts/abc') as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe(
      '/admin/sign-in?next=%2Fadmin%2Fdrafts%2Fabc',
    );
  });
});

describe('afterSignIn', () => {
  it('returns to the owner page that asked', () => {
    expect(afterSignIn('/admin/drafts/abc')).toBe('/admin/drafts/abc');
    expect(afterSignIn('/admin?tab=x')).toBe('/admin?tab=x');
  });

  it('goes to the drafts list for anything else', () => {
    expect(afterSignIn(undefined)).toBe('/admin');
    expect(afterSignIn('https://elsewhere.example.test/admin')).toBe('/admin');
    expect(afterSignIn('//elsewhere.example.test/admin')).toBe('/admin');
    expect(afterSignIn('/administrator')).toBe('/admin');
    expect(afterSignIn('/admin/sign-in')).toBe('/admin');
    expect(afterSignIn('/recipes/x')).toBe('/admin');
  });
});
