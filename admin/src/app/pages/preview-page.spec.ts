import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DraftStore, PublishError } from '../drafts/draft-store';
import { Draft } from '@shared/drafts/draft.model';
import { SITE_ORIGIN } from '@shared/site-origin';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { PreviewPage } from './preview-page';

const READY: Draft = {
  id: 'draft-1',
  sourceKind: 'pasted',
  sourceUrl: null,
  basedOn: null,
  original: {},
  content: {
    name: 'Test Pilaf',
    description: 'Rice toasted, then simmered.',
    servings: 4,
    prepMinutes: 5,
    cookMinutes: 20,
    totalMinutes: 25,
    category: null,
    tags: [],
    ingredients: [
      {
        qty: 1,
        unit: 'cup',
        item: 'test rice',
        original: '',
        ingredientName: 'rice',
        confirmed: true,
      },
    ],
    steps: [{ text: 'Toast the rice in butter.', original: null, writtenByOwner: false }],
    imagePath: null,
    notes: [],
  },
  publishedSlug: null,
  createdAt: '2026-11-29T10:00:00Z',
  updatedAt: '2026-11-29T10:00:00Z',
};

describe('PreviewPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
  });

  async function render(
    store: Partial<Record<keyof DraftStore, unknown>>,
    inputs: Record<string, string> = {},
  ) {
    TestBed.configureTestingModule({
      imports: [PreviewPage],
      providers: [
        provideRouter([]),
        { provide: SITE_ORIGIN, useValue: 'https://family.example.test' },
        {
          provide: SUPABASE_CONFIG,
          useValue: { url: 'https://project.example.test', anonKey: 'k' },
        },
        { provide: DraftStore, useValue: { get: async () => READY, ...store } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PreviewPage);
    fixture.componentRef.setInput('id', 'draft-1');
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 350));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const el: HTMLElement = fixture.nativeElement;
    const tap = async (selector: string, text: string) => {
      const button = [...el.querySelectorAll<HTMLButtonElement>(selector)].find((b) =>
        b.textContent?.includes(text),
      );
      button!.click();
      await settle();
    };
    return { el, navigate, tap };
  }

  it('previews the draft and publishes it under the slug from its name', async () => {
    const publish = vi.fn(async (_id: string, slug: string) => slug);
    const { el, tap } = await render({ slugAvailable: async () => true, publish });
    expect(el.textContent).toContain('Test Pilaf');
    await tap('app-draft-preview button', 'Publish');
    await tap('app-publish-sheet button', 'Publish');
    expect(publish).toHaveBeenCalledWith('draft-1', 'test-pilaf', READY.content);
    expect(el.querySelector('app-published')).not.toBeNull();
  });

  it('offers a free slug when the one from the name is taken', async () => {
    const { el, tap } = await render({
      slugAvailable: async (slug: string) => slug !== 'test-pilaf',
      recipeBySlug: async () => ({
        slug: 'test-pilaf',
        name: 'Old Pilaf',
        publishedAt: '2026-11-01',
      }),
      freeSlug: async () => 'test-pilaf-2',
    });
    await tap('app-draft-preview button', 'Publish');
    expect(el.querySelector('app-publish-sheet')?.textContent).toContain('test-pilaf-2');
  });

  it('closes the sheet and shows why when the database refuses', async () => {
    const { el, tap } = await render({
      slugAvailable: async () => true,
      publish: async () => {
        throw new PublishError('unconfirmed_ingredient', 'Confirm 1 ingredient.');
      },
    });
    await tap('app-draft-preview button', 'Publish');
    await tap('app-publish-sheet button', 'Publish');
    expect(el.querySelector('app-publish-sheet')).toBeNull();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Confirm 1 ingredient');
  });

  it('says why Publish is off when the draft still needs something', async () => {
    const draft = { ...READY, content: { ...READY.content, totalMinutes: null } };
    const { el } = await render({ get: async () => draft });
    const publish = [...el.querySelectorAll<HTMLButtonElement>('app-draft-preview button')].find(
      (b) => b.textContent?.includes('Publish'),
    )!;
    expect(publish.disabled).toBe(true);
    expect(el.querySelector('#preview-why')?.textContent).toContain('Add total time');
    expect(publish.getAttribute('aria-describedby')).toBe('preview-why');
  });

  it('opens with the publish sheet up when Publish was tapped on the review', async () => {
    const { el } = await render({ slugAvailable: async () => true }, { publish: '1' });
    expect(el.querySelector('app-publish-sheet')).not.toBeNull();
  });

  it('publishes an edit over its recipe, without asking for a link', async () => {
    const publish = vi.fn(async (_id: string, slug: string) => slug);
    const edit = { ...READY, sourceKind: 'recipe' as const, editsSlug: 'old-pilaf' };
    const { el, tap } = await render({ get: async () => edit, publish });
    await tap('app-draft-preview button', 'Publish');
    expect(publish).toHaveBeenCalledWith('draft-1', 'old-pilaf', edit.content);
    expect(el.querySelector('app-publish-sheet')).toBeNull();
    expect(el.querySelector('app-published')?.textContent).toContain('old-pilaf');
  });

  it('goes back to editing', async () => {
    const { navigate, tap } = await render({});
    await tap('app-draft-preview button', 'Back to editing');
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1']);
  });
});
