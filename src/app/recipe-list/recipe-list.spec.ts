import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { RecipeSummaryRow } from '../recipes/recipe-store';
import { SUPABASE_CONFIG } from '../supabase-config';
import { RecipeList } from './recipe-list';

/** As the database sends them: Home maps these with toSummary. */
const ROWS: RecipeSummaryRow[] = [
  {
    slug: 'dal',
    name: 'Red lentil dal',
    tags: ['vegetarian', 'soup'],
    total_minutes: 45,
    recipe_ingredients: [
      { position: 1, item: 'red lentils' },
      { position: 2, item: 'ginger' },
    ],
  },
  {
    slug: 'chowder',
    name: 'Clam chowder',
    tags: ['soup', 'seafood'],
    total_minutes: 90,
    recipe_ingredients: [
      { position: 1, item: 'razor clams' },
      { position: 2, item: 'bacon, diced' },
    ],
  },
  {
    slug: 'tacos',
    name: 'Black bean tacos',
    tags: ['vegetarian'],
    total_minutes: 20,
    recipe_ingredients: [{ position: 1, item: 'black beans' }],
  },
];

describe('RecipeList', () => {
  let fixture: ComponentFixture<RecipeList>;
  let el: HTMLElement;

  const names = () => [...el.querySelectorAll('.row-name')].map((n) => n.textContent!.trim());
  const type = async (text: string) => {
    const input = el.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RecipeList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CONFIG, useValue: { url: 'https://p.example.test', anonKey: 'k' } },
        { provide: AuthService, useValue: { signedIn: () => false } },
      ],
    });
    fixture = TestBed.createComponent(RecipeList);
    el = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((req) => req.url.startsWith('https://p.example.test/rest/v1/recipes?'))
      .flush(ROWS);
    await fixture.whenStable();
  });

  it('lists every recipe with its total time', () => {
    expect(names()).toEqual(['Red lentil dal', 'Clam chowder', 'Black bean tacos']);
    expect(el.textContent).toContain('1 hr 30 min');
    expect(el.querySelector('.count')!.textContent).toContain('3 recipes');
  });

  it('builds tag chips, most-used first, with All current', () => {
    const chips = [...el.querySelectorAll('.chips .chip')];
    expect(chips.map((c) => c.textContent!.trim())).toEqual([
      'All',
      'Soup',
      'Vegetarian',
      'Seafood',
    ]);
    expect(chips[0].getAttribute('aria-current')).toBe('page');
  });

  it('filters by the tag in the URL', async () => {
    fixture.componentRef.setInput('tag', 'seafood');
    await fixture.whenStable();
    expect(names()).toEqual(['Clam chowder']);
    const current = el.querySelector('.chips [aria-current=page]')!;
    expect(current.textContent!.trim()).toBe('Seafood');
  });

  it('ignores a tag no recipe has', async () => {
    fixture.componentRef.setInput('tag', 'dessert');
    await fixture.whenStable();
    expect(names().length).toBe(3);
  });

  it('searches names, tags and ingredients, all words must match', async () => {
    await type('clams');
    expect(names()).toEqual(['Clam chowder']);
    await type('vegetarian beans');
    expect(names()).toEqual(['Black bean tacos']);
  });

  it('shows an empty state that clears the search', async () => {
    await type('pavlova');
    expect(names()).toEqual([]);
    el.querySelector<HTMLButtonElement>('.empty button')!.click();
    await fixture.whenStable();
    expect(names().length).toBe(3);
  });

  it('hides the Add recipe link from visitors', () => {
    expect(el.querySelector('a.add')).toBeNull();
  });
});

describe('RecipeList, signed in as the owner', () => {
  it('links to the import screen', async () => {
    TestBed.configureTestingModule({
      imports: [RecipeList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CONFIG, useValue: { url: 'https://p.example.test', anonKey: 'k' } },
        { provide: AuthService, useValue: { signedIn: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(RecipeList);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((req) => req.url.startsWith('https://p.example.test/rest/v1/recipes?'))
      .flush(ROWS);
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a.add');
    expect(link?.textContent?.trim()).toBe('Add recipe');
    expect(link?.getAttribute('href')).toBe('/admin/import');
  });
});

describe('RecipeList when the list fails to load', () => {
  it('says so instead of breaking the page', async () => {
    TestBed.configureTestingModule({
      imports: [RecipeList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CONFIG, useValue: { url: 'https://p.example.test', anonKey: 'k' } },
      ],
    });
    const fixture = TestBed.createComponent(RecipeList);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((req) => req.url.startsWith('https://p.example.test/rest/v1/recipes?'))
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("The recipe list didn't load");
  });
});
