import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenStore } from '../kitchen/kitchen-store';
import { routes } from '../app.routes';
import { kitchenProviders, storyKitchen } from '../../../../src/storybook/kitchen-fixtures';

// The captain reported Add a meal as broken once a meal had been cooked: the router's input
// binding set each routed page's unmatched `now` input to undefined, and daysAgo() threw.
describe('Plan through the real routes after a meal is cooked', () => {
  it('lists Up next and the recipes in Add a meal', async () => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    const oneCooked = {
      ...storyKitchen,
      meals: storyKitchen.meals.filter((m) => !m.cookedAt || m.id === 'm5'),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        ...kitchenProviders(oneCooked),
        // The route guards ask the auth service to confirm the role before opening a page.
        {
          provide: AuthService,
          useValue: {
            session: signal({ userId: 'story-admin' }),
            role: computed(() => 'admin'),
            signedIn: computed(() => true),
            ensureRole: async () => 'admin',
          },
        },
      ],
    });
    await TestBed.inject(KitchenStore).load();

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/plan');
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;

    const upNext = el.querySelector('app-meal-queue')!;
    expect(upNext.textContent).toContain('Up next');
    expect(upNext.textContent).toContain('Sheet-pan salmon');

    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => /add a meal/i.test(b.textContent ?? b.getAttribute('aria-label') ?? ''))!
      .click();
    harness.detectChanges();
    const sheet = el.querySelector('app-add-meal-sheet')!;
    expect(sheet.textContent).toContain('Lentil soup');
  });
});
