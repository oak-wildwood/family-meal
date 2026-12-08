import { TestBed } from '@angular/core/testing';
import { KitchenStore } from '../kitchen/kitchen-store';
import {
  emptyKitchen,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { Kitchen } from '../kitchen/kitchen.model';
import { PantryPage } from './pantry-page';

async function render(kitchen: Kitchen) {
  localStorage.clear();
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  TestBed.configureTestingModule({ providers: kitchenProviders(kitchen, { role: 'member' }) });
  const store = TestBed.inject(KitchenStore);
  await store.load();
  const fixture = TestBed.createComponent(PantryPage);
  fixture.detectChanges();
  return { store, fixture, el: fixture.nativeElement as HTMLElement };
}

const button = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === label,
  ) as HTMLButtonElement;

describe('PantryPage', () => {
  it('sets an item Low, which puts it on the grocery list', async () => {
    const { store, fixture, el } = await render(storyKitchen);
    expect(el.querySelector('.summary')!.textContent).toContain('13 items · 3 low · 2 out');
    button(el, 'Cheddar: Low').click();
    fixture.detectChanges();
    const cheddar = store.kitchen().pantry.find((p) => p.id === 'p4')!;
    expect(cheddar.state).toBe('low');
    expect(button(el, 'Cheddar: Low').getAttribute('aria-pressed')).toBe('true');
    const row = button(el, 'Cheddar: Low').closest('li')!;
    expect(row.textContent).toContain('On the grocery list');
  });

  it('collapses a place', async () => {
    const { fixture, el } = await render(storyKitchen);
    const head = el.querySelector<HTMLButtonElement>('.place-head')!;
    head.click();
    fixture.detectChanges();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).not.toContain('Salmon fillets');
  });

  it('moves and removes an item from its sheet', async () => {
    const { store, fixture, el } = await render(storyKitchen);
    [...el.querySelectorAll<HTMLButtonElement>('.text')]
      .find((b) => b.textContent!.includes('Peas'))!
      .click();
    fixture.detectChanges();
    const sheet = el.querySelector('dialog')!;
    [...sheet.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Pantry')!.click();
    fixture.detectChanges();
    expect(store.kitchen().pantry.find((p) => p.id === 'p6')!.place).toBe('pantry');
    [...el.querySelectorAll<HTMLButtonElement>('.text')]
      .find((b) => b.textContent!.includes('Peas'))!
      .click();
    fixture.detectChanges();
    button(el, 'Stop tracking Peas').click();
    fixture.detectChanges();
    expect(store.kitchen().pantry.some((p) => p.id === 'p6')).toBe(false);
  });

  it('starts an empty pantry from the staples', async () => {
    const { store, fixture, el } = await render(emptyKitchen);
    expect(el.textContent).toContain('Start with the staples');
    const addN = () =>
      [...el.querySelectorAll('button')].find((b) => /^Add \d/.test(b.textContent!.trim()))!;
    expect(addN().disabled).toBe(true);
    button(el, 'Eggs').click();
    button(el, 'Olive oil').click();
    fixture.detectChanges();
    expect(addN().textContent!.trim()).toBe('Add 2 items');
    addN().click();
    fixture.detectChanges();
    expect(store.kitchen().pantry).toHaveLength(2);
    expect(el.textContent).toContain('Eggs');
    expect(el.textContent).not.toContain('Start with the staples');
  });
});
