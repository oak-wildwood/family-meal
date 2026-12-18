import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../auth/auth.service';
import { SITE_ORIGIN } from '../../site-origin';
import { Recipe } from '../recipe.model';
import { RecipePage } from './recipe-page';

const RECIPE: Recipe = {
  slug: 'test-salad',
  name: 'Test Salad',
  description: 'Invented for tests.',
  servings: 4,
  prepMinutes: 10,
  cookMinutes: 0,
  totalMinutes: 10,
  tags: ['salad'],
  ingredients: [
    { qty: 1, unit: 'head', item: 'lettuce' },
    { qty: 0.25, unit: 'cup', item: 'tahini', group: 'For the dressing' },
    { qty: 1.5, unit: 'tablespoons', item: 'lemon juice', group: 'For the dressing' },
    { item: 'Salt, to taste' },
  ],
  steps: [{ title: 'Toss', text: 'Toss everything.', timerMinutes: 2 }],
};

describe('RecipePage', () => {
  let fixture: ComponentFixture<RecipePage>;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RecipePage],
      providers: [provideRouter([]), { provide: SITE_ORIGIN, useValue: 'https://example.test' }],
    });
    fixture = TestBed.createComponent(RecipePage);
    fixture.componentRef.setInput('recipe', RECIPE);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('groups consecutive lines under their heading, in file order', () => {
    const lists = [...el.querySelectorAll('.ingredients ul.list')];
    expect(lists.map((l) => l.querySelectorAll('li').length)).toEqual([1, 2, 1]);
    const headings = [...el.querySelectorAll('.ingredients .group')].map((h) =>
      h.textContent!.trim(),
    );
    expect(headings).toEqual(['For the dressing']);
  });

  it('shows quantities as fractions, quantity first', () => {
    const rows = [...el.querySelectorAll('.ingredients .ing')].map((r) =>
      r.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual([
      '1 head lettuce',
      '1/4 cup tahini',
      '1 1/2 tablespoons lemon juice',
      'Salt, to taste',
    ]);
  });

  it('links Start cooking to cook mode and shows step timers', () => {
    expect(el.querySelector('a.start')!.getAttribute('href')).toBe('/recipes/test-salad/cook');
    expect(el.querySelector('.timer-hint')!.textContent).toContain('2 min');
  });

  describe('size', () => {
    const scaledRecipe: Recipe = {
      ...RECIPE,
      ingredients: [
        { key: 'tahini', qty: 0.75, unit: 'cup', item: 'tahini' },
        ...RECIPE.ingredients.slice(3),
      ],
      steps: [{ text: 'Whisk {tahini} of tahini for 30 seconds.' }],
    };

    it('shows the recipe as written at 1x, with no marks or notes', async () => {
      fixture.componentRef.setInput('recipe', scaledRecipe);
      await fixture.whenStable();
      expect(el.querySelector('.step-text')!.textContent).toContain(
        'Whisk 3/4 cup of tahini for 30 seconds.',
      );
      expect(el.querySelector('.scaled')).toBeNull();
      expect(el.querySelector('.scale-notes')).toBeNull();
    });

    it('scales lines, step amounts and servings, marks what changed and passes it to cook mode', async () => {
      fixture.componentRef.setInput('recipe', scaledRecipe);
      fixture.componentRef.setInput('size', 2 / 3);
      await fixture.whenStable();
      expect(el.querySelector('.serves')!.textContent!.trim()).toBe('2 1/2');
      expect([...el.querySelectorAll('.scaled')].map((s) => s.textContent!.trim())).toEqual([
        '1/2 cup',
        '1/2 cup',
      ]);
      expect(el.querySelector('.step-text')!.textContent).toContain(
        'Whisk 1/2 cup of tahini for 30 seconds.',
      );
      expect(el.querySelector('.scale-notes')!.textContent).toContain('Taste and adjust');
      expect(el.querySelector('a.start')!.getAttribute('href')).toBe(
        '/recipes/test-salad/cook?scale=2%2F3',
      );
    });

    it('renders at 1x when routed, whatever the router binds to size', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter(
            [{ path: 'recipes/:slug', component: RecipePage, resolve: { recipe: () => RECIPE } }],
            withComponentInputBinding(),
          ),
          { provide: SITE_ORIGIN, useValue: 'https://example.test' },
        ],
      });
      const harness = await RouterTestingHarness.create();
      for (const url of ['/recipes/test-salad', '/recipes/test-salad?size=2']) {
        await harness.navigateByUrl(url, RecipePage);
        const page: HTMLElement = harness.routeNativeElement!;
        expect(page.querySelector('.serves')!.textContent!.trim()).toBe('4');
        expect(page.querySelector('a.start')!.getAttribute('href')).toBe(
          '/recipes/test-salad/cook',
        );
      }
    });
  });

  describe('Share', () => {
    const shareButton = () => el.querySelector<HTMLButtonElement>('button.share')!;
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };

    afterEach(() => vi.unstubAllGlobals());

    it('opens the share sheet with the public URL', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { share });
      shareButton().click();
      await settle();
      expect(share).toHaveBeenCalledWith({
        title: 'Test Salad',
        url: 'https://example.test/recipes/test-salad',
      });
    });

    it('ignores a closed share sheet', async () => {
      const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
      vi.stubGlobal('navigator', { share });
      shareButton().click();
      await settle();
      expect(shareButton().textContent).toContain('Share');
    });

    it('copies the link where there is no share sheet', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      shareButton().click();
      await settle();
      expect(writeText).toHaveBeenCalledWith('https://example.test/recipes/test-salad');
      expect(shareButton().textContent).toContain('Link copied');
    });
  });

  describe('Edit', () => {
    async function renderAs(role: 'admin' | 'member' | null) {
      const ensureRole = vi.fn().mockResolvedValue(role ?? 'none');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [RecipePage],
        providers: [
          provideRouter([]),
          { provide: SITE_ORIGIN, useValue: 'https://example.test' },
          {
            provide: AuthService,
            useValue: { signedIn: () => role !== null, role: () => role, ensureRole },
          },
        ],
      });
      const f = TestBed.createComponent(RecipePage);
      f.componentRef.setInput('recipe', RECIPE);
      await f.whenStable();
      f.detectChanges();
      return { page: f.nativeElement as HTMLElement, ensureRole };
    }

    it('links a signed-in admin to edit the recipe', async () => {
      const { page } = await renderAs('admin');
      const link = page.querySelector<HTMLAnchorElement>('a.edit');
      expect(link?.getAttribute('href')).toBe('/admin/recipes/test-salad/edit');
    });

    it('looks up the role once the page is in the browser', async () => {
      const { ensureRole } = await renderAs('admin');
      expect(ensureRole).toHaveBeenCalled();
    });

    it('shows no Edit to a household member', async () => {
      const { page } = await renderAs('member');
      expect(page.querySelector('a.edit')).toBeNull();
    });

    it('shows no Edit to a signed-out viewer', async () => {
      const { page, ensureRole } = await renderAs(null);
      expect(page.querySelector('a.edit')).toBeNull();
      expect(ensureRole).not.toHaveBeenCalled();
    });

    it('shows no Edit where the app has no Supabase setup', () => {
      expect(el.querySelector('a.edit')).toBeNull();
    });

    it('hides Edit once the admin signs out', async () => {
      const role = signal<'admin' | null>('admin');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [RecipePage],
        providers: [
          provideRouter([]),
          { provide: SITE_ORIGIN, useValue: 'https://example.test' },
          {
            provide: AuthService,
            useValue: { signedIn: () => true, role, ensureRole: async () => 'admin' },
          },
        ],
      });
      const f = TestBed.createComponent(RecipePage);
      f.componentRef.setInput('recipe', RECIPE);
      await f.whenStable();
      f.detectChanges();
      expect(f.nativeElement.querySelector('a.edit')).not.toBeNull();
      role.set(null);
      await f.whenStable();
      f.detectChanges();
      expect(f.nativeElement.querySelector('a.edit')).toBeNull();
    });
  });
});
