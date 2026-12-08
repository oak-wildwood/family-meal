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

  it('shows the shelf and go-tos, and every recipe once searching', async () => {
    const { el, search } = await open();
    const labels = () => [...el.querySelectorAll('h3.k-label')].map((h) => h.textContent!.trim());
    expect(labels()).toEqual(['From Ideas', 'Go-tos']);
    search('chicken');
    expect(labels()).toContain('All recipes');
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

  it('makes a go-to from a search with no match and plans it', async () => {
    const { store, fixture, el, search } = await open();
    search('Tacos from the truck');
    expect(el.textContent).toContain('No recipe or go-to called Tacos from the truck');
    el.querySelector<HTMLButtonElement>('.create')!.click();
    fixture.detectChanges();
    const goTo = store.kitchen().goTos.find((g) => g.name === 'Tacos from the truck')!;
    expect(queued(store.kitchen().meals).at(-1)!.goToId).toBe(goTo.id);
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
    expect(el.textContent).not.toContain('Browse ideas');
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
