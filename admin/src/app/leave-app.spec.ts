import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { ADMIN_PATH, SITE_BASE, leaveApp } from './leave-app';

describe('leaveApp', () => {
  let assign: ReturnType<typeof vi.fn>;

  function run(url: string, siteBase = '') {
    assign = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SITE_BASE, useValue: siteBase },
        { provide: DOCUMENT, useValue: { location: { assign } } },
      ],
    });
    return TestBed.runInInjectionContext(() =>
      leaveApp({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
  }

  it('leaves for a site path with a full page load', () => {
    expect(run('/recipes/test-soup')).toBe(false);
    expect(assign).toHaveBeenCalledWith('/recipes/test-soup');
  });

  it('sends the site path to the site dev server when there is one', () => {
    run('/', 'http://localhost:4200');
    expect(assign).toHaveBeenCalledWith('http://localhost:4200/');
  });

  it('sends an unknown admin path home', () => {
    const result = run('/admin/no-such-page');
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/admin');
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('ADMIN_PATH', () => {
  it('matches the admin app and nothing that only starts like it', () => {
    expect(ADMIN_PATH.test('/admin')).toBe(true);
    expect(ADMIN_PATH.test('/admin/plan')).toBe(true);
    expect(ADMIN_PATH.test('/admin?next=x')).toBe(true);
    expect(ADMIN_PATH.test('/administrator')).toBe(false);
    expect(ADMIN_PATH.test('/recipes/admin')).toBe(false);
  });
});
