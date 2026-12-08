import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SITE_ORIGIN } from '@shared/site-origin';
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
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SharePage);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    return { fixture, navigate, navigateByUrl };
  }

  it('hands a shared link and its title to the import screen', async () => {
    const { fixture, navigate } = render({ text: 'Lentil Soup https://example.test/lentils' });
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/admin/import'], {
      queryParams: { url: 'https://example.test/lentils', title: 'Lentil Soup' },
      replaceUrl: true,
    });
  });

  it('opens the paste screen for shared text with no link', async () => {
    const { fixture, navigate } = render({ text: '1 cup test rice\nSimmer it.' });
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/admin/import'], {
      queryParams: { text: '1 cup test rice\nSimmer it.' },
      replaceUrl: true,
    });
  });

  it('says so when the share holds nothing', async () => {
    const { fixture, navigate } = render({ text: '  ' });
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain("didn't include a link");
  });

  it('opens this site’s own recipe instead of offering to import it', async () => {
    const { fixture, navigateByUrl } = render({
      url: 'https://family.example.test/recipes/lentil-soup',
    });
    await fixture.whenStable();
    expect(navigateByUrl).toHaveBeenCalledWith('/recipes/lentil-soup', { replaceUrl: true });
  });
});
