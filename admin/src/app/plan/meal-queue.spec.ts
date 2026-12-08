import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { KitchenStore } from '../kitchen/kitchen-store';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { MealQueue } from './meal-queue';

async function render(role: 'admin' | 'member' = 'admin') {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), ...kitchenProviders(storyKitchen, { role })],
  });
  await TestBed.inject(KitchenStore).load();
  const fixture = TestBed.createComponent(MealQueue);
  fixture.componentRef.setInput('now', STORY_NOW);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, store: TestBed.inject(KitchenStore) };
}

const texts = (el: HTMLElement, sel: string) =>
  [...el.querySelectorAll(sel)].map((n) => n.textContent!.trim());

describe('MealQueue', () => {
  beforeEach(() => localStorage.clear());

  it('shows the queue in order, with last-had words and no dates', async () => {
    const { el } = await render();
    expect(texts(el, '.queue .name')).toEqual([
      'Sheet-pan salmon',
      'Spaghetti with meat sauce',
      'Pizza night',
      'Chicken fried rice',
    ]);
    expect(texts(el, '.queue .line')).toEqual([
      'Last had 5 weeks ago',
      'Last had 2 weeks ago',
      'Go-to · last week',
      'New · Lunch too',
    ]);
  });

  it('shows leftovers in the fridge and cooked meals crossed off', async () => {
    const { el } = await render();
    expect(el.querySelector('.fridge')?.textContent).toContain(
      'Black bean chili · about 3 servings',
    );
    expect(texts(el, '.cooked-name')).toEqual(['Wonton soup', 'Black bean chili']);
  });

  it('marks a meal cooked with one tap, with an undo', async () => {
    const { el, fixture, store } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="Mark Sheet-pan salmon cooked"]')!.click();
    fixture.detectChanges();
    expect(store.kitchen().meals.find((m) => m.id === 'm1')?.cookedAt).toBeTruthy();
    expect(el.querySelector('.snack')?.textContent).toContain('Sheet-pan salmon cooked');
    el.querySelector<HTMLButtonElement>('.snack button')!.click();
    expect(store.kitchen().meals.find((m) => m.id === 'm1')?.cookedAt).toBeNull();
  });

  it('adds a pantry need to the grocery list', async () => {
    const { el, fixture, store } = await render();
    el.querySelector<HTMLButtonElement>('.need')!.click();
    fixture.detectChanges();
    expect(store.kitchen().groceries.some((g) => g.name === 'lemons')).toBe(true);
    expect(el.querySelector('.need.on-list')?.textContent).toContain('lemons on the list');
  });

  it('reorders from the keyboard on the handle', async () => {
    const { el, store } = await render();
    const handle = el.querySelector<HTMLButtonElement>('[data-handle="m2"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    const order = store
      .kitchen()
      .meals.filter((m) => !m.cookedAt)
      .sort((a, b) => a.position - b.position)
      .map((m) => m.id);
    expect(order).toEqual(['m2', 'm1', 'm3', 'm4']);
  });

  it('gives a member no reorder handles', async () => {
    const { el } = await render('member');
    expect(el.querySelector('.handle')).toBeNull();
    expect(el.querySelectorAll('.cook')).toHaveLength(4);
  });
});
