import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DraftStore } from '../drafts/draft-store';
import { Draft, DraftContent } from '@shared/drafts/draft.model';
import { SITE_ORIGIN } from '@shared/site-origin';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { DraftPage } from './draft-page';

const DRAFT: Draft = {
  id: 'draft-1',
  sourceKind: 'site',
  sourceUrl: 'https://recipes.example.test/pilaf',
  basedOn: 'https://recipes.example.test/pilaf',
  original: { description: 'Copied.', steps: ['Toast the rice.'] },
  content: {
    name: 'Test Pilaf',
    description: 'Copied.',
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
        group: 'For the rice',
        original: '1 cup test rice',
        ingredientName: 'rice',
        confirmed: true,
      },
    ],
    steps: [{ text: 'Toast the rice.', original: 'Toast the rice.', writtenByOwner: false }],
    imagePath: null,
    notes: [],
  },
  publishedSlug: null,
  createdAt: '2026-11-29T10:00:00Z',
  updatedAt: '2026-11-29T10:00:00Z',
};

describe('DraftPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  async function render(
    draft: Draft = DRAFT,
    save = vi.fn(async () => undefined),
    uploadPhoto = vi.fn(async (_photo: Blob) => 'uploads/new.jpg'),
  ) {
    TestBed.configureTestingModule({
      imports: [DraftPage],
      providers: [
        provideRouter([]),
        { provide: SITE_ORIGIN, useValue: 'https://family.example.test' },
        {
          provide: SUPABASE_CONFIG,
          useValue: { url: 'https://project.example.test', anonKey: 'k' },
        },
        {
          provide: DraftStore,
          useValue: {
            get: async () => structuredClone(draft),
            save,
            uploadPhoto,
            pantryNames: async () => [{ name: 'rice', recipes: 2 }],
            knownTags: async () => ['side'],
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DraftPage);
    fixture.componentRef.setInput('id', 'draft-1');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      edit(c: DraftContent): void;
      leave(publish: boolean): Promise<void>;
      answer(ask: { kind: 'tag' } | { kind: 'group'; group: string }, raw: string): void;
      draft(): Draft | null;
      setPhoto(path: string | null): void;
      photoUrl(): string | null;
      photoBusy(): boolean;
      addPhoto(picker: HTMLInputElement): Promise<void>;
      problem: { (): string | null; set(v: string | null): void };
    };
    return { fixture, page, navigate, save, uploadPhoto };
  }

  it('loads the draft into the review screen', async () => {
    const { fixture } = await render();
    expect(fixture.nativeElement.querySelector('app-draft-review')).not.toBeNull();
  });

  it('saves the newest edit before opening the preview', async () => {
    const { page, navigate, save } = await render();
    page.edit({ ...DRAFT.content, description: 'My own words.' });
    await page.leave(false);
    expect(save).toHaveBeenCalledWith(
      'draft-1',
      expect.objectContaining({ description: 'My own words.' }),
    );
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1', 'preview'], {});
  });

  it('opens the publish sheet on the preview for Publish', async () => {
    const { page, navigate } = await render();
    await page.leave(true);
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1', 'preview'], {
      queryParams: { publish: 1 },
    });
  });

  it('stays, and says so, when the save fails', async () => {
    const { fixture, page, navigate } = await render(
      DRAFT,
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    page.edit({ ...DRAFT.content, description: 'My own words.' });
    await page.leave(false);
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('saved');
  });

  it('adds a tag and renames a heading from the small sheet', async () => {
    const { page } = await render();
    page.answer({ kind: 'tag' }, ' Weeknight ');
    page.answer({ kind: 'group', group: 'For the rice' }, 'Rice');
    expect(page.draft()!.content.tags).toEqual(['weeknight']);
    expect(page.draft()!.content.ingredients[0].group).toBe('Rice');
  });

  it('shows the photo, and removes it', async () => {
    const { fixture, page, save } = await render({
      ...DRAFT,
      content: { ...DRAFT.content, imagePath: 'imports/test-pilaf.jpg' },
    });
    expect(page.photoUrl()).toBe(
      'https://project.example.test/storage/v1/object/public/recipe-photos/imports/test-pilaf.jpg',
    );
    const img = fixture.nativeElement.querySelector('.photo-thumb') as HTMLImageElement;
    expect(img.src).toBe(page.photoUrl());
    expect(fixture.nativeElement.querySelector('.photo-drop')?.textContent).toContain(
      'From recipes.example.test',
    );
    page.setPhoto(null);
    expect(page.draft()!.content.imagePath).toBeNull();
    await page.leave(false);
    expect(save).toHaveBeenCalledWith('draft-1', expect.objectContaining({ imagePath: null }));
  });

  describe('adding a photo', () => {
    const picker = () => {
      const input = document.createElement('input');
      input.type = 'file';
      const file = new File(['x'], 'pilaf.jpg', { type: 'image/jpeg' });
      Object.defineProperty(input, 'files', { value: [file] });
      return input;
    };
    // jsdom draws nothing, so the browser's image calls are stand-ins.
    const canDraw = () => {
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => ({ width: 3200, height: 2400, close: () => undefined })),
      );
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage: () => undefined,
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
        done(new Blob(['jpeg'], { type: 'image/jpeg' })),
      );
    };
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('stores the photo and points the draft at it', async () => {
      canDraw();
      const { page, uploadPhoto } = await render();
      page.problem.set('Your last change isn’t saved yet. It saves again with your next edit.');
      await page.addPhoto(picker());
      expect(uploadPhoto).toHaveBeenCalledWith(expect.any(Blob));
      expect(page.draft()!.content.imagePath).toBe('uploads/new.jpg');
      expect(page.photoBusy()).toBe(false);
      // A save error that was already showing still shows.
      expect(page.problem()).toContain('isn’t saved');
    });

    it('says when the file is not a photo it can read', async () => {
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => {
          throw new Error('decode');
        }),
      );
      const { page, uploadPhoto } = await render();
      await page.addPhoto(picker());
      expect(uploadPhoto).not.toHaveBeenCalled();
      expect(page.problem()).toContain('isn’t a photo');
      expect(page.photoBusy()).toBe(false);
    });

    it('says when the upload fails, and clears that once one works', async () => {
      canDraw();
      const upload = vi
        .fn(async (_photo: Blob) => 'uploads/new.jpg')
        .mockRejectedValueOnce(new Error('offline'));
      const { page } = await render(DRAFT, undefined, upload);
      await page.addPhoto(picker());
      expect(page.problem()).toContain('Check your connection');
      expect(page.draft()!.content.imagePath).toBeNull();
      await page.addPhoto(picker());
      expect(page.problem()).toBeNull();
      expect(page.draft()!.content.imagePath).toBe('uploads/new.jpg');
    });
  });

  it('sends a published draft to where it went', async () => {
    const { navigate } = await render({ ...DRAFT, publishedSlug: 'test-pilaf' });
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1', 'preview'], {
      replaceUrl: true,
    });
  });
});
