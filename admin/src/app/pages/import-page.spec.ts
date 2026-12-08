import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DraftImport, ImportError, ImportResult } from '../drafts/draft-import';
import { DraftStore } from '../drafts/draft-store';
import { Draft } from '@shared/drafts/draft.model';
import { SITE_ORIGIN } from '@shared/site-origin';
import { ImportPage } from './import-page';

const DRAFT: Draft = {
  id: 'draft-1',
  sourceKind: 'site',
  sourceUrl: 'https://recipes.example.test/soup',
  basedOn: null,
  original: {},
  content: {
    name: 'Test Soup',
    description: '',
    servings: null,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
    category: null,
    tags: [],
    ingredients: [],
    steps: [],
    imagePath: null,
    notes: [],
  },
  publishedSlug: null,
  createdAt: '2026-11-29T10:00:00Z',
  updatedAt: '2026-11-29T10:00:00Z',
};

describe('ImportPage', () => {
  function render(answer: () => Promise<ImportResult>, inputs: Record<string, string> = {}) {
    const importer = { fromLink: vi.fn(answer), fromText: vi.fn(answer) };
    const store = {
      get: vi.fn(async () => DRAFT),
      recipeBySlug: vi.fn(async (slug: string) => ({
        slug,
        name: 'Test Stew',
        publishedAt: '2026-11-20',
      })),
    };
    TestBed.configureTestingModule({
      imports: [ImportPage],
      providers: [
        provideRouter([]),
        { provide: SITE_ORIGIN, useValue: 'https://family.example.test' },
        { provide: DraftImport, useValue: importer },
        { provide: DraftStore, useValue: store },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ImportPage);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const tapImport = async () => {
      el.querySelector<HTMLButtonElement>('.btn-primary')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, importer, navigate, tapImport };
  }

  const shared = { url: 'https://recipes.example.test/soup', title: 'Test Soup' };

  it('opens a new draft for review', async () => {
    const { importer, navigate, tapImport } = render(
      async () => ({ result: 'created', draftId: 'draft-9' }),
      shared,
    );
    await tapImport();
    expect(importer.fromLink).toHaveBeenCalledWith('https://recipes.example.test/soup');
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-9'], { replaceUrl: true });
  });

  it('shows a refused site with the server’s reason and a retry', async () => {
    const { el, importer, tapImport } = render(
      async () => ({ result: 'blocked', message: 'The site took too long to answer.' }),
      shared,
    );
    await tapImport();
    expect(el.textContent).toContain('The site took too long to answer.');
    await tapImport();
    expect(importer.fromLink).toHaveBeenCalledTimes(2);
  });

  it('offers the existing draft when the link was imported before', async () => {
    const { el, tapImport } = render(
      async () => ({ result: 'already_imported', draftId: 'draft-1', slug: null }),
      shared,
    );
    await tapImport();
    expect(el.textContent).toContain('Test Soup');
  });

  it('names the published recipe when the link already became one', async () => {
    const { el, tapImport } = render(
      async () => ({ result: 'already_imported', draftId: null, slug: 'test-stew' }),
      shared,
    );
    await tapImport();
    expect(el.textContent).toContain('Test Stew');
    expect(el.querySelector('a[href="/recipes/test-stew"]')).not.toBeNull();
  });

  it('sends the owner to sign in, and back, when the session is gone', async () => {
    const { navigate, tapImport } = render(async () => {
      throw new ImportError('signed_out', 'Sign in to import recipes.');
    }, shared);
    await tapImport();
    expect(navigate).toHaveBeenCalledWith(['/admin/sign-in'], expect.anything());
  });

  it('says drafts are unavailable instead of blaming the site, and keeps the link', async () => {
    const { el, importer, tapImport } = render(async () => {
      throw new ImportError(
        'unavailable',
        'Drafts are unavailable right now. Try again in a minute.',
      );
    }, shared);
    await tapImport();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Drafts are unavailable');
    expect(el.textContent).not.toContain("didn't let us in");
    await tapImport();
    expect(importer.fromLink).toHaveBeenCalledTimes(2);
  });

  it('drops an answer that arrives after Cancel', async () => {
    let answer!: (r: ImportResult) => void;
    const { fixture, el, navigate } = render(() => new Promise((r) => (answer = r)), shared);
    el.querySelector<HTMLButtonElement>('.btn-primary')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.btn-ghost')!.click();
    answer({ result: 'created', draftId: 'draft-9' });
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens on the paste screen for shared text, and says when it found no recipe', async () => {
    const { fixture, el, importer } = render(async () => ({ result: 'unreadable_text' }), {
      text: 'just some words',
    });
    expect(el.querySelector('textarea')).not.toBeNull();
    el.querySelector<HTMLFormElement>('form')!.requestSubmit();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(importer.fromText).toHaveBeenCalledWith('just some words', undefined);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No ingredients or steps');
  });

  it('drops a paste import’s answer after Back', async () => {
    let answer!: (r: ImportResult) => void;
    const { fixture, el, navigate } = render(() => new Promise((r) => (answer = r)), {
      text: '1 cup test rice',
    });
    el.querySelector<HTMLFormElement>('form')!.requestSubmit();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.backlink')!.click();
    answer({ result: 'created', draftId: 'draft-9' });
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();
  });
});
