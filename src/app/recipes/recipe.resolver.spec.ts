import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RedirectCommand,
  RouterStateSnapshot,
  convertToParamMap,
} from '@angular/router';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { SITE_ORIGIN } from '@shared/site-origin';
import { RecipeStore } from '@shared/recipes/recipe-store';
import { recipeResolver } from './recipe.resolver';
import { Recipe } from '@shared/recipes/recipe.model';

const RECIPE: Recipe = {
  slug: 'test-soup',
  name: 'Test soup',
  description: 'A soup for tests.',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 10,
  totalMinutes: 15,
  tags: [],
  ingredients: [{ qty: 1, unit: 'cup', item: 'water' }],
  steps: [{ text: 'Boil.' }],
};

describe('recipeResolver', () => {
  let get: ReturnType<typeof vi.fn>;

  const resolve = () => {
    const route = { paramMap: convertToParamMap({ slug: 'test-soup' }) } as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() =>
      firstValueFrom(recipeResolver(route, {} as RouterStateSnapshot) as Observable<unknown>),
    );
  };

  beforeEach(() => {
    get = vi.fn();
    // The document outlives each test; start without a JSON-LD block.
    document.getElementById('recipe-json-ld')?.remove();
    TestBed.configureTestingModule({
      providers: [
        { provide: RecipeStore, useValue: { get } },
        { provide: SITE_ORIGIN, useValue: 'https://example.test' },
      ],
    });
  });

  it('sets the JSON-LD before the route activates', async () => {
    get.mockReturnValue(of(RECIPE));
    expect(await resolve()).toBe(RECIPE);
    const script = TestBed.inject(DOCUMENT).getElementById('recipe-json-ld')!;
    expect(JSON.parse(script.textContent!)).toMatchObject({ '@type': 'Recipe', name: 'Test soup' });
  });

  it('sends an unknown slug Home', async () => {
    get.mockReturnValue(of(null));
    const result = await resolve();
    expect(result).toBeInstanceOf(RedirectCommand);
    expect((result as RedirectCommand).redirectTo.toString()).toBe('/');
  });

  it('fails the navigation when the database fails, leaving no JSON-LD behind', async () => {
    get.mockReturnValue(throwError(() => new Error('down')));
    await expect(resolve()).rejects.toThrow('down');
    expect(TestBed.inject(DOCUMENT).getElementById('recipe-json-ld')).toBeNull();
  });
});
