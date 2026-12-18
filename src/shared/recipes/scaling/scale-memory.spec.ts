import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../auth/auth.service';
import { SUPABASE_CONFIG } from '../../supabase-config';
import { ScaleMemory, scaleColumns, scaleFromColumns } from './scale-memory';

const SUPABASE = 'https://project.example.test';

function setup(signedIn = true) {
  const auth = {
    session: signal(signedIn ? { userId: 'user-1' } : null),
    headers: async () => ({ Authorization: 'Bearer test' }),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SUPABASE_CONFIG, useValue: { url: SUPABASE, anonKey: 'anon-key' } },
      { provide: AuthService, useValue: auth },
    ],
  });
  return { memory: TestBed.inject(ScaleMemory), http: TestBed.inject(HttpTestingController) };
}

/** Lets the awaited headers resolve so the request is made. */
const tick = () => new Promise((r) => setTimeout(r));

describe('scaleColumns and scaleFromColumns', () => {
  it('store a factor or a pot size, and nothing for 1x', () => {
    expect(scaleColumns(2 / 3)).toEqual({ factor: 2 / 3, quarts: null });
    expect(scaleColumns({ quarts: 3 })).toEqual({ factor: null, quarts: 3 });
    expect(scaleColumns(1)).toBeNull();
    expect(scaleFromColumns('0.5', null)).toBe(0.5);
    expect(scaleFromColumns(null, 3)).toEqual({ quarts: 3 });
    expect(scaleFromColumns(null, null)).toBe(1);
  });
});

describe('ScaleMemory', () => {
  it('is 1x and saves nothing when signed out', async () => {
    const { memory, http } = setup(false);
    expect(await memory.recall('test-chili')).toBe(1);
    expect(await memory.remember('test-chili', 2)).toBe(false);
    http.verify();
  });

  it('recalls the size saved for a recipe', async () => {
    const { memory, http } = setup();
    const size = memory.recall('test-chili');
    await tick();
    const req = http.expectOne((r) => r.url.includes('recipe_scales?'));
    expect(req.request.url).toContain('recipes.slug=eq.test-chili');
    req.flush([{ factor: null, quarts: 3 }]);
    expect(await size).toEqual({ quarts: 3 });
  });

  it('reads a failure as 1x', async () => {
    const { memory, http } = setup();
    const size = memory.recall('test-chili');
    await tick();
    http.expectOne(() => true).flush('down', { status: 500, statusText: 'Error' });
    expect(await size).toBe(1);
  });

  it('upserts a size, and clears it at 1x', async () => {
    const { memory, http } = setup();
    const saved = memory.remember('test-chili', 2 / 3);
    await tick();
    http.expectOne((r) => r.url.includes('recipes?select=id')).flush([{ id: 'recipe-1' }]);
    await tick();
    const post = http.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toBe(
      `${SUPABASE}/rest/v1/recipe_scales?on_conflict=user_id,recipe_id`,
    );
    expect(post.request.body).toMatchObject({ recipe_id: 'recipe-1', factor: 2 / 3, quarts: null });
    expect(post.request.headers.get('Prefer')).toContain('merge-duplicates');
    post.flush(null);
    expect(await saved).toBe(true);

    const cleared = memory.remember('test-chili', 1);
    await tick();
    http.expectOne((r) => r.url.includes('recipes?select=id')).flush([{ id: 'recipe-1' }]);
    await tick();
    const del = http.expectOne((r) => r.method === 'DELETE');
    expect(del.request.url).toContain('recipe_scales?recipe_id=eq.recipe-1');
    del.flush(null);
    await cleared;
    http.verify();
  });

  it('answers false instead of throwing when a save fails', async () => {
    const { memory, http } = setup();
    const saved = memory.remember('test-chili', 2);
    await tick();
    http.expectOne(() => true).flush('offline', { status: 0, statusText: 'Unknown Error' });
    expect(await saved).toBe(false);
  });
});
