import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DraftStore } from '../drafts/draft-store';
import { KitchenStore } from '../kitchen/kitchen-store';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { HistoryPage } from './history-page';
import { IdeasPage, promoteProblem } from './ideas-page';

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

describe('IdeasPage, making a go-to a recipe', () => {
  async function render(promoteGoTo: (id: string) => Promise<string>) {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...kitchenProviders(storyKitchen),
        { provide: DraftStore, useValue: { promoteGoTo } },
      ],
    });
    await TestBed.inject(KitchenStore).load();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(IdeasPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Make a recipe from Pizza night"]',
    )!;
    return { fixture, el, button, navigate };
  }

  it('offers it on go-tos only', async () => {
    const { el } = await render(async () => 'draft-1');
    expect(el.querySelectorAll('.promote').length).toBe(3);
  });

  it('opens the draft made from the go-to', async () => {
    const promote = vi.fn(async () => 'draft-1');
    const { fixture, button, navigate } = await render(promote);
    button.click();
    await fixture.whenStable();
    expect(promote).toHaveBeenCalledWith('pizza');
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1']);
  });

  it('says so when the draft could not be opened', async () => {
    const { fixture, el, button, navigate } = await render(async () => {
      throw new HttpErrorResponse({ status: 0 });
    });
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'You’re offline. Make Pizza night a recipe',
    );
    expect(button.disabled).toBe(false);
  });

  it('says why when retrying would not help', () => {
    const refused = (hint: string) =>
      new HttpErrorResponse({ status: 400, error: { hint, message: 'x' } });
    expect(promoteProblem(refused('go_to_not_found'), 'Pizza night')).toContain(
      'isn’t a quick meal anymore',
    );
    expect(promoteProblem(refused('not_admin'), 'Pizza night')).toContain('Only an admin');
    expect(promoteProblem(new Error('boom'), 'Pizza night')).toContain('Try again in a minute');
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
