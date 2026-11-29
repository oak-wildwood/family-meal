import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SITE_ORIGIN } from '../site-origin';
import { SharePage } from './share-page';

describe('SharePage', () => {
  function render(inputs: Record<string, string>) {
    TestBed.configureTestingModule({
      imports: [SharePage],
      providers: [
        provideRouter([]),
        { provide: SITE_ORIGIN, useValue: 'https://family.example.test' },
      ],
    });
    const fixture = TestBed.createComponent(SharePage);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    return fixture;
  }

  it('shows the shared link with a hand-off to Claude', async () => {
    const fixture = render({ text: 'Lentil Soup https://example.test/lentils' });
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.label')?.textContent).toBe('Lentil Soup');
    expect(el.querySelector('.link')?.getAttribute('href')).toBe('https://example.test/lentils');
    const claude = el.querySelector<HTMLAnchorElement>('.btn-primary')!;
    expect(decodeURIComponent(claude.href)).toContain('https://example.test/lentils');
  });

  it('copies the link and says so, also to screen readers', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const fixture = render({ url: 'https://example.test/lentils' });
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('.btn-ghost')!.click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledWith('https://example.test/lentils');
    expect(el.querySelector('.btn-ghost')?.textContent?.trim()).toBe('Link copied');
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Link copied');
    vi.unstubAllGlobals();
  });

  it('keeps the button as it was when the clipboard refuses', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const fixture = render({ url: 'https://example.test/lentils' });
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('.btn-ghost')!.click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalled();
    expect(el.querySelector('.btn-ghost')?.textContent?.trim()).toBe('Copy link');
    vi.unstubAllGlobals();
  });

  it('says so when the share has no link', async () => {
    const fixture = render({ text: 'no link here' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.link')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("didn't include a link");
  });

  it('opens this site’s own recipe instead of offering to import it', async () => {
    const fixture = render({ url: 'https://family.example.test/recipes/lentil-soup' });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith('/recipes/lentil-soup', { replaceUrl: true });
  });
});
