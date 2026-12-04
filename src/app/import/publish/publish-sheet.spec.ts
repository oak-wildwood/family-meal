import { TestBed } from '@angular/core/testing';
import { PublishSheet, slugProblem } from './publish-sheet';

describe('slugProblem', () => {
  it('lets a free, well-formed slug through', () => {
    expect(slugProblem('herby-lentil-salad', null)).toBeNull();
    expect(slugProblem('dal2', null)).toBeNull();
  });

  it('asks for a slug when there is none', () => {
    expect(slugProblem('', null)).toBe('Give the recipe a link.');
  });

  it('refuses capitals, spaces, edge and double dashes, and other characters', () => {
    for (const bad of [
      'Lentil-salad',
      'lentil salad',
      '-lentil',
      'lentil-',
      'lentil--salad',
      'lentil_salad',
      'café',
    ]) {
      expect(slugProblem(bad, null)).toBe('Use lowercase letters, numbers and single dashes.');
    }
  });

  it('refuses a slug another recipe has', () => {
    expect(
      slugProblem('lentil-salad', { by: 'Lemony Lentil Salad', suggestion: 'lentil-salad-2' }),
    ).toBe("Pick a link that isn't taken.");
  });
});

describe('PublishSheet', () => {
  beforeAll(() => {
    // jsdom has no modal dialogs; opening one is the browser's job, not this spec's.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  });

  function buttons(taken: { by: string; suggestion: string } | null) {
    TestBed.configureTestingModule({ imports: [PublishSheet] });
    const fixture = TestBed.createComponent(PublishSheet);
    fixture.componentRef.setInput('slug', 'lentil-salad');
    fixture.componentRef.setInput('taken', taken);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
  }

  it('offers Not yet while the link is free', () => {
    expect(buttons(null)).toContain('Not yet');
  });

  it('drops Not yet while the link is taken, leaving the suggestion as the way on', () => {
    const shown = buttons({ by: 'Lemony Lentil Salad', suggestion: 'lentil-salad-herby' });
    expect(shown).not.toContain('Not yet');
    expect(shown).toContain('Use lentil-salad-herby');
  });

  function tap(target: Element, clientX: number, clientY: number) {
    for (const type of ['pointerdown', 'click']) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }));
    }
  }

  function sheet() {
    TestBed.configureTestingModule({ imports: [PublishSheet] });
    const fixture = TestBed.createComponent(PublishSheet);
    fixture.componentRef.setInput('slug', 'lentil-salad');
    fixture.detectChanges();
    let dismissed = 0;
    fixture.componentInstance.dismiss.subscribe(() => dismissed++);
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
    dialog.getBoundingClientRect = () => new DOMRect(0, 300, 360, 460);
    return { dialog, dismissed: () => dismissed };
  }

  it('dismisses on a tap on the scrim above the sheet', () => {
    const { dialog, dismissed } = sheet();
    tap(dialog, 180, 100);
    expect(dismissed()).toBe(1);
  });

  it('stays open when a press inside the sheet is released over the scrim', () => {
    const { dialog, dismissed } = sheet();
    dialog
      .querySelector('input')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 400 }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 180, clientY: 100 }));
    expect(dismissed()).toBe(0);
  });

  it('stays open on a tap inside the sheet', () => {
    const { dialog, dismissed } = sheet();
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 180, clientY: 400 }));
    dialog
      .querySelector('h2')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 180, clientY: 100 }));
    expect(dismissed()).toBe(0);
  });
});
