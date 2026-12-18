import { TestBed } from '@angular/core/testing';
import type { DraftIngredient } from '@shared/drafts/draft.model';
import { IngredientSheet, type PantryName } from './ingredient-sheet';

const parsley: DraftIngredient = {
  qty: 1,
  unit: 'large handful',
  item: 'flat-leaf parsley',
  original: '1 large handful flat-leaf parsley',
  ingredientName: 'parsley',
  confirmed: false,
};

const names: PantryName[] = [
  { name: 'parsley', recipes: 6 },
  { name: 'red onion', recipes: 9 },
];

describe('IngredientSheet', () => {
  it('asks to remove the line', () => {
    TestBed.configureTestingModule({ imports: [IngredientSheet] });
    const fixture = TestBed.createComponent(IngredientSheet);
    fixture.componentRef.setInput('line', parsley);
    let removed = 0;
    fixture.componentInstance.remove.subscribe(() => removed++);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Remove this line')!
      .click();
    expect(removed).toBe(1);
  });

  beforeAll(() => {
    // jsdom has no modal dialogs; opening one is the browser's job, not this spec's.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  });

  function render(line: DraftIngredient = parsley) {
    TestBed.configureTestingModule({ imports: [IngredientSheet] });
    const fixture = TestBed.createComponent(IngredientSheet);
    fixture.componentRef.setInput('line', line);
    fixture.componentRef.setInput('pantryNames', names);
    const saved: DraftIngredient[] = [];
    fixture.componentInstance.save.subscribe((l) => saved.push(l));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const options = () =>
      [...el.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim());
    const save = () => el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const type = (value: string) => {
      const box = el.querySelector<HTMLInputElement>('#ing-pantry')!;
      box.value = value;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, el, saved, options, save, type };
  }

  it('offers matching names, then a new one made from the item', () => {
    const { options, type } = render();
    type('pars');
    expect(options()).toEqual(['parsley in 6 recipes', 'Create “flat-leaf parsley”']);
  });

  it('offers no new name when the item already has one', () => {
    const { options, type } = render({ ...parsley, item: 'red onion, sliced' });
    type('red');
    expect(options()).toEqual(['red onion in 9 recipes']);
  });

  it('waits for a pick after the name box changes, then saves that name', () => {
    const { fixture, el, saved, save, type } = render();
    expect(save().disabled).toBe(false);
    type('flat-leaf parsley');
    expect(save().disabled).toBe(true);
    el.querySelector<HTMLElement>('[role="option"]:last-child')!.click();
    fixture.detectChanges();
    save().click();
    expect(saved[0]).toMatchObject({ ingredientName: 'flat-leaf parsley', confirmed: true });
  });

  it('holds Save while Qty cannot be read, so the typed quantity is never dropped', () => {
    const { fixture, el, saved, save } = render();
    const qty = el.querySelector<HTMLInputElement>('#ing-qty')!;
    qty.value = 'a pinch';
    qty.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(save().disabled).toBe(true);
    expect(qty.getAttribute('aria-invalid')).toBe('true');
    save().click();
    expect(saved.length).toBe(0);
    qty.value = '1 1/2';
    qty.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(save().disabled).toBe(false);
    save().click();
    expect(saved[0].qty).toBe(1.5);
  });

  it('saves how the line scales, and drops the rule when it goes back to Scales', () => {
    const { fixture, el, saved, save } = render({ ...parsley, scale: 'fixed' });
    const chip = (label: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.chip')].find(
        (b) => b.textContent?.trim() === label,
      )!;
    expect(chip('Stays the same').getAttribute('aria-pressed')).toBe('true');

    chip('Not below').click();
    fixture.detectChanges();
    expect(save().disabled).toBe(true);
    const min = el.querySelector<HTMLInputElement>('#ing-min')!;
    min.value = '1/2';
    min.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    save().click();
    expect(saved[0].scale).toEqual({ min: 0.5 });

    chip('Scales').click();
    fixture.detectChanges();
    save().click();
    expect('scale' in saved[1]).toBe(false);
  });
});
