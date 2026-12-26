import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Recipe } from '@shared/recipes/recipe.model';
import { CookMode } from './cook-mode';

const RECIPE: Recipe = {
  slug: 'test-soup',
  name: 'Test Soup',
  description: 'Invented for tests.',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 10,
  totalMinutes: 15,
  tags: [],
  ingredients: [
    { qty: 2, unit: 'cups', item: 'vegetable stock' },
    { qty: 1, unit: 'cup', item: 'pecans, chopped' },
    { item: 'Salt, to taste', group: 'To finish' },
  ],
  steps: [
    { text: 'Boil the stock.' },
    { title: 'Simmer', text: 'Simmer for a bit.', timerMinutes: 2 },
    { text: 'Add the pecans, season with salt and serve.' },
  ],
};

describe('CookMode', () => {
  let fixture: ComponentFixture<CookMode>;
  let el: HTMLElement;

  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent!.trim() === label,
    )!;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    // jsdom has <dialog> but not showModal/close; browsers do.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    TestBed.configureTestingModule({ imports: [CookMode], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(CookMode);
    fixture.componentRef.setInput('recipe', RECIPE);
    el = fixture.nativeElement;
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts on step 1 with Back disabled', () => {
    expect(el.querySelector('.counter')!.textContent).toContain('1 of 3');
    expect(el.querySelector('.text')!.textContent).toContain('Boil the stock.');
    expect(button('Back').disabled).toBe(true);
    expect(el.querySelector('.timer')).toBeNull();
  });

  it('moves with Next, Back and the arrow keys, and ends on Finish', async () => {
    button('Next').click();
    await settle();
    expect(el.querySelector('.label')!.textContent).toContain('Step 2 · Simmer');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await settle();
    expect(el.querySelector('.counter')!.textContent).toContain('3 of 3');
    expect(el.querySelector('a.btn-primary')!.textContent).toContain('Finish');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await settle();
    expect(el.querySelector('.counter')!.textContent).toContain('2 of 3');
  });

  it('pages on a tap in the step area: left third back, the rest forward', async () => {
    const main = el.querySelector<HTMLElement>('.main')!;
    main.getBoundingClientRect = () => ({ left: 0, width: 360 }) as DOMRect;
    const tap = async (target: Element, clientX: number) => {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX }));
      await settle();
    };
    const counter = () => el.querySelector('.counter')!.textContent;

    await tap(el.querySelector('.text')!, 300);
    expect(counter()).toContain('2 of 3');
    await tap(el.querySelector('.text')!, 60);
    expect(counter()).toContain('1 of 3');
    // The step's own controls keep their meaning.
    await tap(button('All ingredients'), 300);
    expect(counter()).toContain('1 of 3');
    await tap(el.querySelector('.text')!, 300);
    await tap(el.querySelector('.timer')!, 300);
    expect(counter()).toContain('2 of 3');
    // A stray tap on the last step stays put; Finish leaves.
    await tap(el.querySelector('.text')!, 300);
    await tap(el.querySelector('.text')!, 300);
    expect(counter()).toContain('3 of 3');
  });

  it('runs a step timer that keeps going on other steps', async () => {
    button('Next').click();
    await settle();
    expect(el.querySelector('.timer-time')!.textContent).toBe('2:00');

    button('Start').click();
    await settle();
    vi.advanceTimersByTime(30_000);
    await settle();
    expect(el.querySelector('.timer-time')!.textContent).toBe('1:30');
    expect(el.querySelector('.timer-note')!.textContent).toBe('of 2 min');

    button('Next').click();
    await settle();
    expect(el.querySelector('.other')!.textContent).toContain('Simmer');

    vi.advanceTimersByTime(90_000);
    await settle();
    expect(el.querySelector('.other')!.textContent).toContain("Time's up");
  });

  it('offers a timer from the time in the step text when none is stored', async () => {
    fixture.componentRef.setInput('recipe', {
      ...RECIPE,
      steps: [{ text: 'Cook on high pressure for 4 minutes.' }, { text: 'Serve.' }],
    });
    await settle();
    expect(el.querySelector('.timer-time')!.textContent).toBe('4:00');
    expect(el.querySelector('.timer-note')!.textContent).toBe('4 min');
    button('Start').click();
    button('Next').click();
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(el.querySelector('.timer')).toBeNull();
    expect(el.querySelector('.other')!.textContent).toContain('3:00');
  });

  it('keeps timers when you leave cook mode and come back', async () => {
    const reopen = async () => {
      fixture.destroy();
      vi.advanceTimersByTime(30_000);
      fixture = TestBed.createComponent(CookMode);
      fixture.componentRef.setInput('recipe', RECIPE);
      el = fixture.nativeElement;
      await settle();
      await settle();
    };
    button('Next').click();
    await settle();
    button('Start').click();
    await settle();

    await reopen();
    expect(el.querySelector('.other')!.textContent).toContain('1:30');
    vi.advanceTimersByTime(30_000);
    await settle();
    expect(el.querySelector('.other')!.textContent).toContain('1:00');

    // One that ends while away says so on the way back in.
    vi.advanceTimersByTime(40_000);
    await reopen();
    expect(el.querySelector('.other')!.textContent).toContain("Time's up");
  });

  it('docks the timer in the bottom bar while the big one is out of view', async () => {
    let report!: (ratio: number) => void;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { intersectionRatio: number }[]) => void) {
          report = (intersectionRatio) => callback([{ intersectionRatio }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    button('Next').click();
    await settle();
    expect(el.querySelector('.dock')).toBeNull();

    report(0);
    await settle();
    const dock = el.querySelector('.dock')!;
    expect(el.querySelector('.timer')!.classList).toContain('away');
    dock.querySelector('button')!.click();
    vi.advanceTimersByTime(30_000);
    await settle();
    expect(dock.querySelector('.dock-time')!.textContent).toBe('1:30');

    report(1);
    await settle();
    expect(el.querySelector('.dock')).toBeNull();
    expect(el.querySelector('.timer')!.classList).not.toContain('away');
    expect(el.querySelector('.timer-time')!.textContent).toBe('1:30');
  });

  it('pauses and resumes', async () => {
    button('Next').click();
    await settle();
    button('Start').click();
    vi.advanceTimersByTime(10_000);
    await settle();
    button('Pause').click();
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(el.querySelector('.timer-time')!.textContent).toBe('1:50');
    expect(button('Resume')).toBeTruthy();
  });

  it('opens the ingredients over the current step and closes back to it', async () => {
    button('Next').click();
    await settle();
    const sheet = el.querySelector('dialog')!;
    expect(sheet.open).toBe(false);

    button('All ingredients').click();
    await settle();
    expect(sheet.open).toBe(true);
    expect(sheet.textContent).toContain('2 cups');
    expect(sheet.textContent).toContain('vegetable stock');
    expect(sheet.querySelector('.sheet-group')!.textContent).toContain('To finish');

    // Arrow keys belong to the sheet while it's open.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await settle();
    expect(el.querySelector('.counter')!.textContent).toContain('2 of 3');

    el.querySelector<HTMLButtonElement>('[aria-label="Close ingredients"]')!.click();
    await settle();
    expect(sheet.open).toBe(false);
    expect(el.querySelector('.counter')!.textContent).toContain('2 of 3');
  });

  it('cooks at the size in the link', async () => {
    fixture.componentRef.setInput('scale', '1/2');
    await settle();
    button('All ingredients').click();
    await settle();
    const sheet = el.querySelector('dialog')!;
    expect(sheet.textContent).toContain('1 cup');
    expect(sheet.textContent).toContain('1/2 cup');
    expect(sheet.textContent).not.toContain('2 cups');
  });

  it('shows the full recipe name on its own line', () => {
    const name = el.querySelector('.name')!;
    expect(name.textContent!.trim()).toBe('Test Soup');
    expect(name.closest('.bar')).toBeNull();
  });

  it('lists the ingredients each step uses, with amounts', async () => {
    const lines = () =>
      [...el.querySelectorAll('.uses-list li')].map((li) =>
        li.textContent!.replace(/\s+/g, ' ').trim(),
      );
    expect(lines()).toEqual(['2 cups vegetable stock']);

    button('Next').click();
    await settle();
    expect(el.querySelector('.uses-title')).toBeNull();
    expect(button('All ingredients')).toBeTruthy();

    button('Next').click();
    await settle();
    expect(lines()).toEqual(['1 cup pecans, chopped', 'Salt, to taste']);
  });

  it('labels a repeated ingredient with its group', async () => {
    fixture.componentRef.setInput('recipe', {
      ...RECIPE,
      ingredients: [
        { qty: 2, unit: 'tablespoons', item: 'butter, melted', group: 'For the crust' },
        { qty: 0.5, unit: 'cup', item: 'butter, softened', group: 'For the filling' },
      ],
      steps: [{ text: 'Cream the butter.' }],
    });
    await settle();
    expect([...el.querySelectorAll('.uses-group')].map((g) => g.textContent!.trim())).toEqual([
      'For the crust',
      'For the filling',
    ]);
  });
});
