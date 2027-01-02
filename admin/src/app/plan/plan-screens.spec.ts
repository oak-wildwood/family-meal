import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { KitchenStore } from '../kitchen/kitchen-store';
import { queued } from '../kitchen/plan';
import { Kitchen } from '../kitchen/kitchen.model';
import {
  STORY_NOW,
  allCookedKitchen,
  emptyPlanKitchen,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { HouseholdShell } from '../shell/household-shell';
import { AddMealSheet } from './add-meal-sheet';
import { PlanPage } from './plan-page';

function stubDialogs() {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
}

async function setUp(kitchen: Kitchen, role: 'admin' | 'member' = 'admin', routes = [] as never[]) {
  localStorage.clear();
  stubDialogs();
  TestBed.configureTestingModule({
    providers: [provideRouter(routes), ...kitchenProviders(kitchen, { role })],
  });
  const store = TestBed.inject(KitchenStore);
  await store.load();
  return store;
}

const button = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;

describe('AddMealSheet', () => {
  async function open() {
    const store = await setUp(storyKitchen);
    const fixture = TestBed.createComponent(AddMealSheet);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const search = (q: string) => {
      const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = q;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { store, fixture, el, search };
  }

  // The captain's ask (FAM-4, part rework-add-meal), point 1: on open, under the search, every
  // household recipe A to Z with its last-had line, after From Ideas.
  it('lists From Ideas, then Quick meals, then every other recipe A to Z, before any typing', async () => {
    const { el } = await open();
    const labels = [...el.querySelectorAll('h3.k-label')].map((h) => h.textContent!.trim());
    expect(labels).toEqual(['From Ideas', 'Quick meals', 'More recipes']);
    const lists = [...el.querySelectorAll('ul.options')];
    const names = (i: number) =>
      [...lists[i].querySelectorAll('.option-name')].map((n) => n.textContent!.trim());
    expect(names(1)).toEqual(['Breakfast for dinner', 'Pizza night', 'Wonton soup']);
    expect(names(2)).toEqual([
      'Black bean chili',
      'Chicken fried rice',
      'Sheet-pan salmon',
      'Spaghetti with meat sauce',
    ]);
    // Spaghetti was cooked 15 days ago, so it reads "2 weeks ago"; salmon 36 days ago.
    const spaghetti = [...lists[2].querySelectorAll('.option')].find((o) =>
      o.textContent!.includes('Spaghetti with meat sauce'),
    )!;
    expect(spaghetti.textContent).toContain('2 weeks ago');
  });

  it('lists every recipe under one heading when the Ideas shelf is empty', async () => {
    await setUp({ ...storyKitchen, ideas: [] });
    const fixture = TestBed.createComponent(AddMealSheet);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const labels = [...el.querySelectorAll('h3.k-label')].map((h) => h.textContent!.trim());
    expect(labels).toEqual(['Quick meals', 'Recipes']);
    expect(el.querySelectorAll('ul.options')[1].querySelectorAll('.option')).toHaveLength(
      storyKitchen.recipes.length,
    );
  });

  it('adds a meal and says what it adds to the grocery list', async () => {
    const { store, fixture, el, search } = await open();
    search('fried rice');
    el.querySelector<HTMLButtonElement>('.option .k-pill')!.click();
    fixture.detectChanges();
    expect(queued(store.kitchen().meals).at(-1)!.recipeId).toBe('fried-rice');
    expect(el.querySelector('.added')!.textContent).toMatch(
      /Nothing new|Adds .* to the grocery list/,
    );
  });

  it('puts a meal at the top of the plan', async () => {
    const { store, fixture, el, search } = await open();
    button(el, 'Top of plan').click();
    search('lentil');
    el.querySelector<HTMLButtonElement>('.option .k-pill')!.click();
    fixture.detectChanges();
    expect(queued(store.kitchen().meals)[0].recipeId).toBe('lentil-soup');
  });

  // Point 3: the Add button sits below the matches, never above a matching recipe.
  it('puts Add "<name>" as a quick meal below the matching recipe, and plans it on click', async () => {
    const { store, fixture, el, search } = await open();
    search('chicken');
    const create = el.querySelector<HTMLButtonElement>('.create')!;
    expect(create.textContent!.trim()).toBe('Add “chicken” as a quick meal');
    const recipe = [...el.querySelectorAll('.option')].find((o) =>
      o.textContent!.includes('Chicken fried rice'),
    )!;
    expect(recipe.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    search('Tacos from the truck');
    expect(el.textContent).toContain('No recipe or quick meal called Tacos from the truck');
    el.querySelector<HTMLButtonElement>('.create')!.click();
    fixture.detectChanges();
    const goTo = store.kitchen().goTos.find((g) => g.name === 'Tacos from the truck')!;
    expect(queued(store.kitchen().meals).at(-1)!.goToId).toBe(goTo.id);
  });

  it('offers no Add button for an exact recipe name, and a hint with nothing typed', async () => {
    const { el, search } = await open();
    expect(el.querySelector('.create')).toBeNull();
    expect(el.querySelector('.hint')!.textContent).toContain('Type a name to add a quick meal');
    search('pizza night');
    expect(el.querySelector('.create')).toBeNull();
  });

  // Point 4: what is already queued says On the plan, and its button reads Add again.
  it('marks a queued recipe and a queued quick meal On the plan, with Add again', async () => {
    const { store, fixture, el } = await open();
    const row = (name: string) =>
      [...el.querySelectorAll('.option')].find((o) => o.textContent!.includes(name))!;
    for (const name of ['Sheet-pan salmon', 'Pizza night']) {
      expect(row(name).textContent).toContain('On the plan');
      expect(row(name).querySelector('button')!.textContent).toContain('Add again');
    }
    expect(row('Black bean chili').textContent).not.toContain('On the plan');
    expect(row('Black bean chili').querySelector('button')!.textContent!.trim()).toMatch(
      /^Add\b(?! again)/,
    );
    // Adding it puts it on the plan at once, so it reads On the plan too.
    row('Black bean chili').querySelector('button')!.click();
    fixture.detectChanges();
    expect(queued(store.kitchen().meals).at(-1)!.recipeId).toBe('chili');
    expect(row('Black bean chili').textContent).toContain('On the plan');
  });
});

describe('PlanPage states', () => {
  async function page(kitchen: Kitchen, role: 'admin' | 'member' = 'admin') {
    await setUp(kitchen, role);
    const fixture = TestBed.createComponent(PlanPage);
    fixture.componentRef.setInput('now', STORY_NOW);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the queue with a summary and Add a meal', async () => {
    const el = await page(storyKitchen);
    expect(el.querySelector('.summary')!.textContent).toContain('dinners planned');
    expect(el.querySelector('.fab')).toBeTruthy();
  });

  it('offers ideas on an empty plan and lists what was cooked last time', async () => {
    const el = await page(emptyPlanKitchen);
    expect(el.textContent).toContain('Nothing planned yet');
    expect(el.textContent).toContain('Add a meal');
    expect(el.querySelector('.last-time')).toBeTruthy();
    expect(el.querySelector('.summary')!.textContent).toContain('Last plan finished');
  });

  it('offers a new plan once everything is cooked', async () => {
    const el = await page(allCookedKitchen);
    expect(el.textContent).toContain('Everything’s cooked');
    expect(button(el, 'Start a new plan')).toBeTruthy();
  });

  it('hides planning from a member', async () => {
    const el = await page(emptyPlanKitchen, 'member');
    expect(el.textContent).toContain('The plan is empty for now.');
    expect(button(el, 'Add a meal')).toBeUndefined();
    expect(el.querySelector('.fab')).toBeNull();
  });
});

@Component({ template: 'plan' })
class Stub {}

describe('HouseholdShell', () => {
  async function shell(role: 'admin' | 'member') {
    await setUp(storyKitchen, role, [
      {
        path: 'admin',
        component: HouseholdShell,
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'plan' },
          { path: 'plan', component: Stub },
          { path: 'recipes', component: Stub },
        ],
      },
    ] as never[]);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(HouseholdShell);
    await router.navigateByUrl('/admin');
    fixture.detectChanges();
    return { router, el: fixture.nativeElement as HTMLElement };
  }

  const recipesTab = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLAnchorElement>('nav a')].find(
      (a) => a.textContent!.trim() === 'Recipes',
    )!;

  it('opens on the Plan tab', async () => {
    const { router } = await shell('admin');
    expect(router.url).toBe('/admin/plan');
  });

  it('sends an admin to the drafts and a member to the recipe site', async () => {
    expect(recipesTab((await shell('admin')).el).getAttribute('href')).toBe('/admin/recipes');
    TestBed.resetTestingModule();
    expect(recipesTab((await shell('member')).el).getAttribute('href')).toBe('/');
  });
});
