import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { KitchenStore } from '../kitchen/kitchen-store';
import { queued } from '../kitchen/plan';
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
      'Quick meal · last week',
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

  it('opens the recipe from its name in the queue, the fridge and the cooked list', async () => {
    const { el } = await render();
    const links = (sel: string) => [...el.querySelectorAll(sel)].map((a) => a.getAttribute('href'));
    expect(links('.queue a')).toEqual([
      '/recipes/sheet-pan-salmon',
      '/recipes/spaghetti-with-meat-sauce',
      '/recipes/chicken-fried-rice',
    ]);
    expect(links('.fridge a')).toEqual(['/recipes/black-bean-chili']);
    expect(links('.cooked a')).toEqual(['/recipes/black-bean-chili']);
  });

  it('opens the menu from the options button, and from a go-to’s name', async () => {
    const { el, fixture } = await render();
    const dialog = el.querySelector('dialog')!;
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => dialog.removeAttribute('open');
    el.querySelector<HTMLButtonElement>('[aria-label="Options for Sheet-pan salmon"]')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toBe('Sheet-pan salmon');
    el.querySelector<HTMLButtonElement>('[data-meal-id="m3"] .name-btn')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toBe('Pizza night');
    expect(dialog.querySelector('a')).toBeNull();
  });

  it('puts a cooked recipe back in the plan from its tick, not its name', async () => {
    const { el, store } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label^="Black bean chili, cooked"]')!.click();
    expect(store.kitchen().meals.find((m) => m.id === 'm5')?.cookedAt).toBeNull();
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
    // A go-to has nothing in its menu for a member.
    expect(el.querySelectorAll('.more')).toHaveLength(3);
  });
});

describe('MealQueue dragging', () => {
  /** Lays the cards out 100px apart, as jsdom has no layout. */
  function layOut(el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('.queue > li').forEach((li, i) => {
      li.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect;
    });
  }

  function drag(el: HTMLElement, fixture: { detectChanges(): void }, id: string, y: number) {
    const handle = el.querySelector<HTMLElement>(`[data-handle="${id}"]`)!;
    handle.setPointerCapture = () => undefined;
    const pointer = (type: string, clientY = 0) =>
      Object.assign(new Event(type, { bubbles: true }), { button: 0, pointerId: 1, clientY });
    handle.dispatchEvent(pointer('pointerdown'));
    const list = el.querySelector('.queue')!;
    list.dispatchEvent(pointer('pointermove', y));
    fixture.detectChanges();
    const line = [...el.querySelectorAll('.drop-before, .drop-after')].map((n) => ({
      id: n.getAttribute('data-meal-id'),
      after: n.classList.contains('drop-after'),
    }));
    list.dispatchEvent(pointer('pointerup'));
    fixture.detectChanges();
    return line;
  }

  it('drops a card dragged down just before the card the line marks', async () => {
    localStorage.clear();
    const { fixture, el, store } = await render();
    layOut(el);
    const ids = queued(store.kitchen().meals).map((m) => m.id);
    // Above the middle of the third card: the line sits before it.
    const line = drag(el, fixture, ids[0], 240);
    expect(line).toEqual([{ id: ids[2], after: false }]);
    expect(queued(store.kitchen().meals).map((m) => m.id)).toEqual([
      ids[1],
      ids[0],
      ...ids.slice(2),
    ]);
  });

  it('drops a card after the last one', async () => {
    localStorage.clear();
    const { fixture, el, store } = await render();
    layOut(el);
    const ids = queued(store.kitchen().meals).map((m) => m.id);
    const line = drag(el, fixture, ids[0], ids.length * 100 + 50);
    expect(line).toEqual([{ id: ids.at(-1)!, after: true }]);
    expect(queued(store.kitchen().meals).map((m) => m.id)).toEqual([...ids.slice(1), ids[0]]);
  });

  it('leaves a card where it is when dropped beside itself', async () => {
    localStorage.clear();
    const { fixture, el, store } = await render();
    layOut(el);
    const ids = queued(store.kitchen().meals).map((m) => m.id);
    expect(drag(el, fixture, ids[1], 160)).toEqual([]);
    expect(queued(store.kitchen().meals).map((m) => m.id)).toEqual(ids);
  });
});
