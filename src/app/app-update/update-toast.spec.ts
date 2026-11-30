import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppUpdate } from './app-update';
import { UpdateToast } from './update-toast';

function setup() {
  const fake = {
    visible: signal(false),
    reloading: signal(false),
    later: vi.fn(),
    update: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [UpdateToast],
    providers: [{ provide: AppUpdate, useValue: fake }],
  });
  const fixture = TestBed.createComponent(UpdateToast);
  fixture.detectChanges();
  return { fake, fixture, el: fixture.nativeElement as HTMLElement };
}

const button = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;

describe('UpdateToast', () => {
  it('shows nothing until an update is ready, but keeps the live region', () => {
    const { el } = setup();
    expect(el.querySelector('[role=status]')).not.toBeNull();
    expect(el.querySelector('.card')).toBeNull();
  });

  it('offers Later and Update', async () => {
    const { fake, fixture, el } = setup();
    fake.visible.set(true);
    await fixture.whenStable();
    expect(el.textContent).toContain('Update ready');
    button(el, 'Later').click();
    expect(fake.later).toHaveBeenCalled();
    button(el, 'Update').click();
    expect(fake.update).toHaveBeenCalled();
  });

  it('spins and disables Update while it reloads', async () => {
    const { fake, fixture, el } = setup();
    fake.visible.set(true);
    fake.reloading.set(true);
    await fixture.whenStable();
    const update = button(el, 'Update');
    expect(update.disabled).toBe(true);
    expect(update.getAttribute('aria-busy')).toBe('true');
    expect(update.querySelector('.spinner')).not.toBeNull();
  });
});
