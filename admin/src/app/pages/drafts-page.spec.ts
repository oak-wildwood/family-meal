import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { DraftRow, DraftStore } from '../drafts/draft-store';
import { DraftSummary } from '@shared/drafts/draft.model';
import { DraftsPage, WIDE_SCREEN, UNDO_MS } from './drafts-page';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RecipeStore, RecipeSummaryRow, toSummary } from '@shared/recipes/recipe-store';

const SUMMARY: DraftSummary = {
  id: 'draft-1',
  name: 'Test Soup',
  sourceKind: 'pasted',
  sourceUrl: null,
  createdAt: '2026-11-29T10:00:00Z',
  progress: {
    copied: [],
    empty: [],
    mismatched: [],
    toConfirm: [],
    gaps: [],
    left: 0,
    canPublish: true,
    blockedReason: null,
  },
};
const ROW = { id: 'draft-1' } as DraftRow;

/** A stand-in for matchMedia's answer, which jsdom doesn't have. */
class FakeQuery {
  private listener: ((event: MediaQueryListEvent) => void) | null = null;
  constructor(public matches: boolean) {}
  addEventListener(_type: 'change', listener: (event: MediaQueryListEvent) => void) {
    this.listener = listener;
  }
  removeEventListener() {
    this.listener = null;
  }
  change(matches: boolean) {
    this.matches = matches;
    this.listener?.({ matches } as MediaQueryListEvent);
  }
}

describe('DraftsPage', () => {
  beforeAll(() => {
    // jsdom has no <dialog> behavior.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  const SOUP: RecipeSummaryRow = {
    slug: 'test-lentil-soup',
    name: 'Test Lentil Soup',
    tags: [],
    total_minutes: 30,
    recipe_ingredients: [],
  };
  const LIST_URL = 'https://db.example.test/rest/v1/recipes';

  async function render(
    opts: { embedded?: boolean; recipes?: RecipeSummaryRow[]; wide?: FakeQuery } = {},
  ) {
    let drafts = [SUMMARY];
    const store = {
      list: vi.fn(async () => drafts),
      delete: vi.fn(async () => {
        drafts = [];
        return ROW;
      }),
      restore: vi.fn(async () => {
        drafts = [SUMMARY];
      }),
    };
    const auth = { signOut: vi.fn(async () => undefined) };
    TestBed.configureTestingModule({
      imports: [DraftsPage],
      providers: [
        provideRouter([]),
        { provide: DraftStore, useValue: store },
        { provide: AuthService, useValue: auth },
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WIDE_SCREEN, useValue: opts.wide ?? null },
        {
          provide: RecipeStore,
          useValue: {
            listRequest: () => ({ url: LIST_URL }),
            toSummaries: (rows: RecipeSummaryRow[]) => rows.map((row) => toSummary(row)),
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DraftsPage);
    if (opts.embedded) fixture.componentRef.setInput('embedded', true);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    if (opts.embedded) http.expectOne(LIST_URL).flush(opts.recipes ?? []);
    else http.expectNone(LIST_URL);
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, store, auth, navigate, navigateByUrl, settle };
  }

  it('opens the Recipes tab on the published recipes', async () => {
    const { el } = await render({ embedded: true, recipes: [SOUP] });
    const row = el.querySelector('.published-row')!;
    expect(row.querySelector<HTMLAnchorElement>('.published-name')!.getAttribute('href')).toBe(
      '/recipes/test-lentil-soup',
    );
    expect(
      row
        .querySelector<HTMLAnchorElement>('[aria-label="Edit Test Lentil Soup"]')!
        .getAttribute('href'),
    ).toBe('/admin/recipes/test-lentil-soup/edit');
    expect(el.querySelector('app-drafts-list')).toBeNull();
  });

  it('switches the Recipes tab to the drafts', async () => {
    const { el, settle } = await render({ embedded: true, recipes: [SOUP] });
    const tabs = [...el.querySelectorAll<HTMLButtonElement>('.recipe-tabs button')];
    expect(tabs.map((t) => t.textContent!.trim())).toEqual(['Published · 1', 'Drafts · 1']);
    tabs[1].click();
    await settle();
    expect(el.querySelector('.published-row')).toBeNull();
    expect(el.querySelector('app-drafts-list')!.classList).toContain('fit');
    expect(el.textContent).toContain('Test Soup');
    expect(tabs[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('leaves the published recipes off the drafts page outside the tabs', async () => {
    const { el } = await render({ recipes: [SOUP] });
    expect(el.querySelector('.published-row')).toBeNull();
  });

  it('opens a draft for review', async () => {
    const { el, navigate } = await render();
    el.querySelector<HTMLButtonElement>('.draft-link')!.click();
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-1']);
  });

  it('deletes from the ⋯ menu without asking, and puts the draft back on Undo', async () => {
    const { el, store, settle } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="More for Test Soup"]')!.click();
    await settle();
    const menu = el.querySelector('dialog')!;
    expect(menu.open).toBe(true);
    menu.querySelector<HTMLButtonElement>('.btn')!.click();
    await settle();
    expect(store.delete).toHaveBeenCalledWith('draft-1');
    expect(el.querySelector('.draft-link')).toBeNull();
    expect(el.querySelector('.toast')?.textContent).toContain('Deleted Test Soup');

    el.querySelector<HTMLButtonElement>('.toast button')!.click();
    await settle();
    expect(store.restore).toHaveBeenCalledWith(ROW);
    expect(el.querySelector('.draft-link')).not.toBeNull();
  });

  it('takes the undo away after a while', async () => {
    const { fixture, el, settle } = await render();
    vi.useFakeTimers();
    try {
      const flush = async (ms = 0) => {
        await vi.advanceTimersByTimeAsync(ms);
        fixture.detectChanges();
      };
      el.querySelector<HTMLButtonElement>('[aria-label="More for Test Soup"]')!.click();
      await flush();
      el.querySelector('dialog')!.querySelector<HTMLButtonElement>('.btn')!.click();
      await flush();
      expect(el.querySelector('.toast')).not.toBeNull();
      await flush(UNDO_MS);
      expect(el.querySelector('.toast')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    await settle();
  });

  it('says so when the undo fails, even though the list reloads', async () => {
    const { el, store, settle } = await render();
    store.restore.mockRejectedValueOnce(new Error('offline'));
    el.querySelector<HTMLButtonElement>('[aria-label="More for Test Soup"]')!.click();
    await settle();
    el.querySelector('dialog')!.querySelector<HTMLButtonElement>('.btn')!.click();
    await settle();
    el.querySelector<HTMLButtonElement>('.toast button')!.click();
    await settle();
    expect(store.list).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("couldn't be put back");
  });

  const buttonNamed = (el: HTMLElement, name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === name,
    )!;

  it('signs out from the Account sheet and leaves for the recipe list', async () => {
    const { el, auth, navigateByUrl, settle } = await render();
    buttonNamed(el, 'Account').click();
    await settle();
    buttonNamed(el, 'Sign out').click();
    await settle();
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
  });

  it('opens the Household page from the Account sheet', async () => {
    const { el, navigateByUrl, settle } = await render();
    buttonNamed(el, 'Account').click();
    await settle();
    buttonNamed(el, 'Household').click();
    await settle();
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/household');
  });

  describe('on a wide screen', () => {
    it('puts the import form beside the lists in the Recipes tab', async () => {
      const { el } = await render({ embedded: true, wide: new FakeQuery(true) });
      expect(el.querySelector('.recipes-split.wide')).not.toBeNull();
      expect(el.querySelector('.import-pane app-import-page')).not.toBeNull();
    });

    it('drops the pane when the window narrows, and brings it back', async () => {
      const wide = new FakeQuery(true);
      const { el, settle } = await render({ embedded: true, wide });
      wide.change(false);
      await settle();
      expect(el.querySelector('.import-pane')).toBeNull();
      wide.change(true);
      await settle();
      expect(el.querySelector('.import-pane')).not.toBeNull();
    });

    it('never splits outside the Recipes tab', async () => {
      const { el } = await render({ wide: new FakeQuery(true) });
      expect(el.querySelector('.import-pane')).toBeNull();
    });
  });

  it('has no import pane on a phone', async () => {
    const { el } = await render({ embedded: true, wide: new FakeQuery(false) });
    expect(el.querySelector('.import-pane')).toBeNull();
  });
});
