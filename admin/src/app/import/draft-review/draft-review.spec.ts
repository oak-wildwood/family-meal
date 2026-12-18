import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { progressOf } from '@shared/drafts/draft-progress';
import type { Draft, DraftContent } from '@shared/drafts/draft.model';
import { reviewDraft } from '../../../../../src/storybook/import-review-fixtures';
import { DraftReview } from './draft-review';

describe('DraftReview', () => {
  function render(draft: Draft = reviewDraft, knownTags: string[] = []) {
    TestBed.configureTestingModule({
      imports: [DraftReview],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(DraftReview);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('progress', progressOf(draft));
    fixture.componentRef.setInput('knownTags', knownTags);
    const emitted: DraftContent[] = [];
    fixture.componentInstance.contentChange.subscribe((c) => emitted.push(c));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
    return { fixture, el, emitted, button };
  }

  it('confirms an unmatched line under a new name made from its item', () => {
    const { emitted, button } = render();
    button('Add name').click();
    const line = emitted[0].ingredients[4];
    expect(line.ingredientName).toBe('dijon mustard');
    expect(line.confirmed).toBe(true);
  });

  it('keeps the name of a guessed match when it is confirmed', () => {
    const { emitted, button } = render();
    button('Looks right').click();
    expect(emitted[0].ingredients[2]).toMatchObject({ ingredientName: 'parsley', confirmed: true });
  });

  it('removes a line that is not an ingredient, and puts it back on Undo', () => {
    const { fixture, emitted, button } = render();
    const before = reviewDraft.content.ingredients;
    const first = before.findIndex((l) => !l.confirmed);
    button('Remove').click();
    expect(emitted[0].ingredients).toEqual(before.filter((_, i) => i !== first));

    // Controlled: the page passes the saved draft back in.
    const after = { ...reviewDraft, content: emitted[0] };
    fixture.componentRef.setInput('draft', after);
    fixture.componentRef.setInput('progress', progressOf(after));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(`Removed “${before[first].original}”`);
    button('Undo').click();
    expect(emitted[1].ingredients).toEqual(before);
  });

  it('forgets a removed line when another draft opens', () => {
    const { fixture, button, el } = render();
    button('Remove').click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Removed');
    const other = { ...reviewDraft, id: 'another-draft' };
    fixture.componentRef.setInput('draft', other);
    fixture.componentRef.setInput('progress', progressOf(other));
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Removed');
  });

  it('reads minutes as a whole number and anything else as a gap', () => {
    const { el, emitted } = render();
    const cook = el.querySelector<HTMLInputElement>('#draft-cookMinutes')!;
    for (const value of ['20', '', 'soon', '-5']) {
      cook.value = value;
      // Read as typed, not on blur: tapping the still-disabled Publish doesn't blur on Android.
      cook.dispatchEvent(new Event('input'));
    }
    expect(emitted.map((c) => c.cookMinutes)).toEqual([20, null, null, null]);
  });

  it('steps servings up from a gap and never below one', () => {
    const draft = { ...reviewDraft, content: { ...reviewDraft.content, servings: null } };
    const { el, emitted } = render(draft);
    const fewer = el.querySelector<HTMLButtonElement>('[aria-label="Fewer servings"]')!;
    expect(fewer.disabled).toBe(true);
    el.querySelector<HTMLButtonElement>('[aria-label="More servings"]')!.click();
    expect(emitted[0].servings).toBe(1);
  });

  it('sets what the recipe is made in, its size, and clears it on a second tap', () => {
    const { fixture, el, emitted, button } = render();
    button('A pressure cooker').click();
    expect(emitted[0].vessel).toEqual({ kind: 'pressure-cooker', quarts: 6 });

    const withPot = { ...reviewDraft, content: emitted[0] };
    fixture.componentRef.setInput('draft', withPot);
    fixture.componentRef.setInput('progress', progressOf(withPot));
    fixture.detectChanges();
    button('3 qt').click();
    expect(emitted[1].vessel).toEqual({ kind: 'pressure-cooker', quarts: 3 });
    button('A pressure cooker').click();
    expect(emitted[2].vessel).toBeNull();

    button('A pan').click();
    const withPan = { ...reviewDraft, content: emitted[3] };
    fixture.componentRef.setInput('draft', withPan);
    fixture.detectChanges();
    const size = el.querySelector<HTMLInputElement>('#draft-pan-size')!;
    size.value = '9x13';
    size.dispatchEvent(new Event('change'));
    expect(emitted[4].vessel).toEqual({ kind: 'pan', size: '9x13' });
  });

  it('offers known tags first, then the draft’s own, and toggles them', () => {
    const draft = {
      ...reviewDraft,
      content: { ...reviewDraft.content, tags: ['vegetarian', 'picnic'] },
    };
    const { el, emitted, button } = render(draft, ['vegetarian', 'weeknight']);
    const chips = [...el.querySelectorAll('#draft-tags .chip')].map((c) => c.textContent?.trim());
    expect(chips).toEqual(['Vegetarian', 'Weeknight', 'Picnic', 'New tag']);
    button('Weeknight').click();
    button('Vegetarian').click();
    expect(emitted[0].tags).toEqual(['vegetarian', 'picnic', 'weeknight']);
    expect(emitted[1].tags).toEqual(['picnic']);
  });

  it('shows each ingredient group heading once, in order', () => {
    const { el } = render();
    const groups = [...el.querySelectorAll('.ing-group .r-group')].map((g) =>
      g.textContent?.trim(),
    );
    expect(groups).toEqual(['For the salad', 'For the dressing']);
  });

  it('flags a copied step even when only the final full stop changed', () => {
    const steps = reviewDraft.content.steps.map((s, i) =>
      i === 2 ? { ...s, text: s.original!.replace(/\.$/, '') } : s,
    );
    const { el } = render({ ...reviewDraft, content: { ...reviewDraft.content, steps } });
    const notes = [...el.querySelectorAll('.hint')].map((n) => n.textContent?.trim());
    expect(notes.filter((n) => n === 'Same as the original. Fine to publish.').length).toBe(3);
  });

  it('asks for words, not a rewrite, when the description or a step is emptied', () => {
    const steps = reviewDraft.content.steps.map((s, i) => (i === 0 ? { ...s, text: '' } : s));
    const { el } = render({
      ...reviewDraft,
      content: { ...reviewDraft.content, description: ' ', steps },
    });
    const notes = [...el.querySelectorAll('.same-note')].map((n) => n.textContent?.trim());
    expect(notes).toContain('Add a description.');
    const pills = [...el.querySelectorAll('.pill-gap')].map((p) => p.textContent?.trim());
    expect(pills).toContain('Needs your words');
    expect(pills).toContain('Empty');
  });

  it('counts an empty step in the Steps header instead of "All in your words"', () => {
    const steps = reviewDraft.content.steps.map((s, i) => ({
      ...s,
      text: i === 0 ? '' : `My step ${i}`,
    }));
    const { el } = render({ ...reviewDraft, content: { ...reviewDraft.content, steps } });
    const head = el.querySelector('#draft-steps .section-head')?.textContent ?? '';
    expect(head).toContain('1 empty');
    expect(head).not.toContain('All in your words');
  });

  it('keeps the title field on a step that is no longer copied', () => {
    const steps = reviewDraft.content.steps.map((s) => ({
      text: `My step about ${s.text.slice(0, 10)}`,
      original: s.original,
      writtenByOwner: false,
    }));
    const { el } = render({ ...reviewDraft, content: { ...reviewDraft.content, steps } });
    expect(el.querySelectorAll('.step-title-input').length).toBe(steps.length);
  });

  it('moves a step’s lead-in into its empty title when the text is changed', () => {
    const { el, emitted } = render();
    const area = el.querySelector<HTMLTextAreaElement>('#draft-step-1')!;
    area.value = 'Soak the onion: Cover it with cold water.';
    area.dispatchEvent(new Event('input'));
    area.dispatchEvent(new Event('change'));
    expect(emitted.at(-1)!.steps[1]).toMatchObject({
      title: 'Soak the onion',
      text: 'Cover it with cold water.',
    });
  });

  describe('editing lines', () => {
    beforeAll(() => {
      // jsdom has no modal dialogs; opening one is the browser's job, not this spec's.
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    });

    function setField(el: HTMLElement, id: string, value: string) {
      const box = el.querySelector<HTMLInputElement>(id)!;
      box.value = value;
      box.dispatchEvent(new Event('input'));
    }

    it('opens a confirmed line from anywhere on its row and saves a new amount', () => {
      const { fixture, el, emitted } = render();
      const row = el.querySelector<HTMLButtonElement>('#draft-ing-0')!;
      expect(row.tagName).toBe('BUTTON');
      expect(row.getAttribute('aria-label')).toBe('Edit 1 cup brown lentils, rinsed');
      row.click();
      fixture.detectChanges();
      expect(el.querySelector('#ing-sheet-title')?.textContent?.trim()).toBe('Edit ingredient');
      setField(el, '#ing-qty', '2');
      setField(el, '#ing-unit', 'cups');
      fixture.detectChanges();
      el.querySelector<HTMLButtonElement>('.sheet button[type="submit"]')!.click();
      expect(emitted.at(-1)!.ingredients[0]).toMatchObject({
        qty: 2,
        unit: 'cups',
        item: 'brown lentils, rinsed',
      });
      expect(emitted.at(-1)!.ingredients.length).toBe(reviewDraft.content.ingredients.length);
    });

    it('adds a new line at the end, under the last heading, once it is saved', () => {
      const { fixture, el, emitted, button } = render();
      button('Add ingredient').click();
      fixture.detectChanges();
      expect(el.querySelector('#ing-sheet-title')?.textContent?.trim()).toBe('Add ingredient');
      expect(el.querySelector('.sheet .imported')).toBeNull();
      expect(emitted.length).toBe(0);
      setField(el, '#ing-qty', '2');
      setField(el, '#ing-unit', 'cans');
      setField(el, '#ing-item', 'kidney beans, drained');
      setField(el, '#ing-pantry', 'kidney beans');
      fixture.detectChanges();
      [...el.querySelectorAll<HTMLElement>('.sheet [role="option"]')]
        .find((o) => o.textContent?.includes('kidney beans'))!
        .click();
      fixture.detectChanges();
      el.querySelector<HTMLButtonElement>('.sheet button[type="submit"]')!.click();
      const lines = emitted.at(-1)!.ingredients;
      expect(lines.length).toBe(reviewDraft.content.ingredients.length + 1);
      expect(lines.at(-1)).toEqual({
        qty: 2,
        unit: 'cans',
        item: 'kidney beans, drained',
        group: reviewDraft.content.ingredients.at(-1)!.group,
        original: '',
        ingredientName: 'kidney beans',
        confirmed: true,
      });
    });

    it('names an added line in the Removed note, though it has no imported text', () => {
      const added = {
        qty: 2,
        unit: 'cans',
        item: 'kidney beans',
        original: '',
        ingredientName: 'kidney beans',
        confirmed: true,
      };
      const draft = {
        ...reviewDraft,
        content: {
          ...reviewDraft.content,
          ingredients: [...reviewDraft.content.ingredients, added],
        },
      };
      const { fixture, el, emitted } = render(draft);
      const index = draft.content.ingredients.length - 1;
      el.querySelector<HTMLButtonElement>(`#draft-ing-${index}`)!.click();
      fixture.detectChanges();
      [...el.querySelectorAll<HTMLButtonElement>('.sheet button')]
        .find((b) => b.textContent?.trim() === 'Remove this line')!
        .click();
      const after = { ...draft, content: emitted.at(-1)! };
      fixture.componentRef.setInput('draft', after);
      fixture.componentRef.setInput('progress', progressOf(after));
      fixture.detectChanges();
      expect(el.querySelector('.removed')?.textContent).toContain('Removed “2 cans kidney beans”');
    });

    it('leaves the draft alone when an add is cancelled', () => {
      const { fixture, el, emitted, button } = render();
      button('Add ingredient').click();
      fixture.detectChanges();
      expect(
        [...el.querySelectorAll('.sheet button')].some(
          (b) => b.textContent?.trim() === 'Remove this line',
        ),
      ).toBe(false);
      [...el.querySelectorAll<HTMLButtonElement>('.sheet button')]
        .find((b) => b.textContent?.trim() === 'Cancel')!
        .click();
      fixture.detectChanges();
      expect(el.querySelector('.sheet')).toBeNull();
      expect(emitted.length).toBe(0);
    });
  });
});
