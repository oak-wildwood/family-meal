import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { KitchenStore } from '../kitchen/kitchen-store';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { HistoryPage } from './history-page';
import { IdeasPage } from './ideas-page';

async function setUp(role: 'admin' | 'member' = 'admin') {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), ...kitchenProviders(storyKitchen, { role })],
  });
  await TestBed.inject(KitchenStore).load();
  return TestBed.inject(KitchenStore);
}

const texts = (el: HTMLElement, sel: string) =>
  [...el.querySelectorAll(sel)].map((n) => n.textContent!.trim());

describe('IdeasPage', () => {
  it('lists the shelf and the go-tos, and adds to the end of the plan', async () => {
    const store = await setUp();
    const fixture = TestBed.createComponent(IdeasPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(texts(el, '.name')).toEqual([
      'Lentil soup',
      'Fish tacos',
      'Chicken curry',
      'Sheet-pan gnocchi',
      'Pizza night',
      'Breakfast for dinner',
      'Wonton soup',
    ]);
    el.querySelector<HTMLButtonElement>('.k-pill')!.click();
    fixture.detectChanges();
    const added = store.kitchen().meals.at(-1)!;
    expect(added.recipeId).toBe('lentil-soup');
    expect(el.querySelector('.done')?.textContent).toContain('Added');
  });

  it('sorts by not had in a while', async () => {
    await setUp();
    const fixture = TestBed.createComponent(IdeasPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    [...el.querySelectorAll<HTMLButtonElement>('.chip')]
      .find((b) => b.textContent!.includes('Not had'))!
      .click();
    fixture.detectChanges();
    expect(texts(el, '.name').slice(0, 4)).toEqual([
      'Lentil soup',
      'Fish tacos',
      'Sheet-pan gnocchi',
      'Chicken curry',
    ]);
  });
});

describe('HistoryPage', () => {
  it('groups cooked meals by relative time, newest first', async () => {
    await setUp();
    const fixture = TestBed.createComponent(HistoryPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(texts(el, '.k-label')).toEqual([
      'This week',
      'Last week',
      '2 weeks ago',
      '3 weeks ago',
      'Last month',
      'Earlier',
    ]);
    expect(texts(el, '.name').slice(0, 2)).toEqual(['Black bean chili', 'Wonton soup']);
  });

  it('lets a member read history without Plan again', async () => {
    await setUp('member');
    const fixture = TestBed.createComponent(HistoryPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.k-pill')).toBeNull();
  });
});
