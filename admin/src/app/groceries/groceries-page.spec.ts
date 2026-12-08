import { TestBed } from '@angular/core/testing';
import { KitchenStore } from '../kitchen/kitchen-store';
import { Kitchen } from '../kitchen/kitchen.model';
import { kitchenProviders, storyKitchen } from '../../../../src/storybook/kitchen-fixtures';
import { GroceriesPage } from './groceries-page';

async function render(kitchen: Kitchen, offline = false) {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: kitchenProviders(kitchen, { role: 'member', offline }),
  });
  const store = TestBed.inject(KitchenStore);
  await store.load();
  const fixture = TestBed.createComponent(GroceriesPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { store, fixture, el: fixture.nativeElement as HTMLElement };
}

const line = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('.line')].find(
    (b) => b.querySelector('.name')!.textContent!.trim() === name,
  )!;

describe('GroceriesPage', () => {
  it('groups the list by store section with why each line is there', async () => {
    const { el } = await render(storyKitchen);
    const labels = [...el.querySelectorAll('section > .k-label, .ticked-head .k-label')].map((h) =>
      h.textContent!.trim(),
    );
    expect(labels[0]).toBe('Produce');
    expect(labels.at(-1)).toBe('Ticked');
    expect(line(el, 'Milk').textContent).toContain('Low in the pantry');
    expect(line(el, 'Paper towels').getAttribute('aria-pressed')).toBe('true');
  });

  it('ticks a line into the Ticked group and marks it Have in the pantry', async () => {
    const { store, fixture, el } = await render(storyKitchen);
    line(el, 'Milk').click();
    fixture.detectChanges();
    expect(line(el, 'Milk').getAttribute('aria-pressed')).toBe('true');
    expect(line(el, 'Milk').closest('.ticked')).toBeTruthy();
    expect(store.kitchen().pantry.find((p) => p.id === 'p3')!.state).toBe('have');
  });

  it('adds an item by hand from the quick-add bar', async () => {
    const { fixture, el } = await render(storyKitchen);
    const input = el.querySelector<HTMLInputElement>('.quick-add input')!;
    input.value = 'Coffee filters';
    el.querySelector<HTMLFormElement>('.quick-add')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(line(el, 'Coffee filters').textContent).toContain('Added');
    expect(input.value).toBe('');
  });

  it('clears the ticked lines', async () => {
    const { fixture, el } = await render(storyKitchen);
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Clear ticked')!
      .click();
    fixture.detectChanges();
    expect(el.querySelector('.ticked')).toBeNull();
  });

  it('says when it is offline', async () => {
    const { el } = await render(storyKitchen, true);
    expect(el.textContent).toContain('You are offline. Ticks are saved here');
    expect(el.querySelector('.summary')!.textContent).toContain('offline');
  });
});

describe('GroceriesPage copy and share', () => {
  afterEach(() => vi.useRealTimers());

  const copyButton = (el: HTMLElement) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Copy')!;

  it('copies the list as plain text and says so, then clears the note', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, el } = await render(storyKitchen);
    vi.useFakeTimers();
    copyButton(el).click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    const text = writeText.mock.calls[0][0] as string;
    expect(text.split('\n')).toContain('Milk'.toLowerCase());
    expect(text).not.toContain('paper towels');
    expect(el.querySelector('[role="status"].sr-only')!.textContent).toContain('Copied');
    vi.advanceTimersByTime(2500);
    fixture.detectChanges();
    expect(el.querySelector('.toast')).toBeNull();
  });

  it('says when the list could not be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, el } = await render(storyKitchen);
    copyButton(el).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.toast')!.textContent).toContain('Couldn’t copy the list');
  });

  it('opens the share sheet with the list where the browser has one', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const { el } = await render(storyKitchen);
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Share the list')!
      .click();
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Groceries' }));
    delete (navigator as { share?: unknown }).share;
  });
});
