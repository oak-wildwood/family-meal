import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { KitchenStore } from '../kitchen/kitchen-store';
import { queued } from '../kitchen/plan';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { MEAL_DRAG_TYPE } from './ideas-page';
import { PlanLayout, PlanPage, asMealRef } from './plan-page';

async function render(layout: PlanLayout, role: 'admin' | 'member' = 'admin') {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), ...kitchenProviders(storyKitchen, { role })],
  });
  const store = TestBed.inject(KitchenStore);
  await store.load();
  const fixture = TestBed.createComponent(PlanPage);
  fixture.componentRef.setInput('now', STORY_NOW);
  fixture.componentRef.setInput('layout', layout);
  fixture.detectChanges();
  return { store, fixture, el: fixture.nativeElement as HTMLElement };
}

/** A drop event carrying a meal, as jsdom has no DataTransfer. */
function dropEvent(type: 'dragover' | 'drop', data: Record<string, string>): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    value: { types: Object.keys(data), getData: (t: string) => data[t] ?? '', dropEffect: '' },
  });
  return event;
}

const labels = (el: HTMLElement) =>
  [...el.querySelectorAll('section.column')].map((s) => s.getAttribute('aria-label'));

describe('PlanPage workspace', () => {
  it('lays out four columns on a laptop', async () => {
    const { el } = await render('wide');
    expect(labels(el)).toEqual(['Queue', 'Ideas', 'Pantry', 'Recently cooked']);
    expect(el.querySelector('.fab')).toBeNull();
    expect(el.querySelector('h1')!.textContent).toContain('This week’s plan');
  });

  it('shows the queue and one switchable pane at tablet width', async () => {
    const { fixture, el } = await render('split');
    expect(labels(el)).toEqual(['Queue', 'Beside the queue']);
    expect(el.querySelector('app-ideas-page')).toBeTruthy();
    [...el.querySelectorAll<HTMLButtonElement>('.pane-tabs .chip')]
      .find((b) => b.textContent!.trim() === 'Pantry')!
      .click();
    fixture.detectChanges();
    expect(el.querySelector('app-pantry-glance')).toBeTruthy();
    expect(el.querySelector('app-ideas-page')).toBeNull();
  });

  it('keeps a member on the single column', async () => {
    const { el } = await render('wide', 'member');
    expect(el.querySelector('.workspace')).toBeNull();
  });

  it('drops a meal from Ideas before the card it lands on', async () => {
    const { store, fixture, el } = await render('wide');
    const before = queued(store.kitchen().meals).map((m) => m.id);
    const target = el.querySelector<HTMLElement>(`[data-meal-id="${before[1]}"]`)!;
    const data = { [MEAL_DRAG_TYPE]: JSON.stringify({ recipeId: 'lentil-soup' }) };
    const over = dropEvent('dragover', data);
    target.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    target.dispatchEvent(dropEvent('drop', data));
    fixture.detectChanges();
    const after = queued(store.kitchen().meals);
    expect(after).toHaveLength(before.length + 1);
    expect(after[1].recipeId).toBe('lentil-soup');
    expect(after.slice(2).map((m) => m.id)).toEqual(before.slice(1));
  });

  it('ignores a drag that is not a meal', async () => {
    const { store, el } = await render('wide');
    const count = store.kitchen().meals.length;
    const zone = el.querySelector<HTMLElement>('.queue-column')!;
    const over = dropEvent('dragover', { 'text/plain': 'hello' });
    zone.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    zone.dispatchEvent(dropEvent('drop', { 'text/plain': 'hello' }));
    expect(store.kitchen().meals).toHaveLength(count);
  });
});

describe('asMealRef', () => {
  it('accepts a recipe or a go-to and nothing else', () => {
    expect(asMealRef('{"recipeId":"r1"}')).toEqual({ recipeId: 'r1' });
    expect(asMealRef('{"goToId":"g1"}')).toEqual({ goToId: 'g1' });
    expect(asMealRef('{}')).toBeNull();
    expect(asMealRef('{"recipeId":3}')).toBeNull();
    expect(asMealRef('null')).toBeNull();
    expect(asMealRef('not json')).toBeNull();
  });
});
