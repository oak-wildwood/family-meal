import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@shared/auth/auth.service';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { DraftContent } from '@shared/drafts/draft.model';
import { Autosave, DraftRow, DraftStore, PublishError, slugify, toDraft } from './draft-store';

const SUPABASE = 'https://project.example.test';
const OWNER = { apikey: 'anon-key', Authorization: 'Bearer owner-token' };
const tick = () => new Promise((resolve) => setTimeout(resolve));

const CONTENT: DraftContent = {
  name: 'Test Soup',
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
      item: 'test lentils',
      original: '1 cup test lentils',
      ingredientName: 'test lentils',
      confirmed: true,
    },
  ],
  steps: [{ text: 'Simmer.', original: 'Simmer.', writtenByOwner: false }],
  imagePath: null,
  notes: [],
};

const ROW: DraftRow = {
  id: 'draft-1',
  source_kind: 'site',
  source_url: 'https://recipes.example.test/soup',
  based_on: 'https://recipes.example.test/soup',
  original: { description: 'Copied.', steps: ['Simmer.'] },
  content: CONTENT,
  published_recipe_id: null,
  published_at: null,
  created_at: '2026-11-28T12:00:00Z',
  updated_at: '2026-11-28T12:05:00Z',
  published: null,
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SUPABASE_CONFIG, useValue: { url: SUPABASE, anonKey: 'anon-key' } },
      { provide: AuthService, useValue: { headers: async () => OWNER } },
    ],
  });
  return { store: TestBed.inject(DraftStore), http: TestBed.inject(HttpTestingController) };
}

describe('DraftStore', () => {
  it('stores a chosen photo under uploads/ as the owner', async () => {
    const { store, http } = setup();
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    const stored = store.uploadPhoto(photo);
    await tick();
    const req = http.expectOne((r) =>
      r.url.startsWith(`${SUPABASE}/storage/v1/object/recipe-photos/uploads/`),
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.url).toMatch(/\/uploads\/[0-9a-f-]{36}\.jpg$/);
    expect(req.request.body).toBe(photo);
    expect(req.request.headers.get('Authorization')).toBe('Bearer owner-token');
    expect(req.request.headers.get('Content-Type')).toBe('image/jpeg');
    expect(req.request.headers.get('x-upsert')).toBe('false');
    req.flush({ Key: 'x' });
    expect(await stored).toBe(req.request.url.split('/recipe-photos/')[1]);
  });

  it('lists unpublished drafts, newest first, with what is left on each', async () => {
    const { store, http } = setup();
    const list = store.list();
    await tick();
    const req = http.expectOne((r) => r.url.startsWith(`${SUPABASE}/rest/v1/recipe_drafts?`));
    expect(req.request.url).toContain('published_at=is.null');
    expect(req.request.url).toContain('order=created_at.desc');
    expect(req.request.headers.get('Authorization')).toBe('Bearer owner-token');
    req.flush([ROW]);
    const [summary] = await list;
    expect(summary).toMatchObject({ id: 'draft-1', name: 'Test Soup', sourceKind: 'site' });
    expect(summary.progress.copied).toEqual([{ kind: 'description' }, { kind: 'step', index: 0 }]);
    // Copied text is only a reminder; it doesn't hold Publish back.
    expect(summary.progress.canPublish).toBe(true);
  });

  it('gets one draft, with the slug once it is published', async () => {
    const { store, http } = setup();
    const got = store.get('draft-1');
    await tick();
    http
      .expectOne((r) => r.url.includes('id=eq.draft-1'))
      .flush([{ ...ROW, published_at: '2026-11-29T00:00:00Z', published: { slug: 'test-soup' } }]);
    expect(await got).toMatchObject({
      id: 'draft-1',
      publishedSlug: 'test-soup',
      basedOn: ROW.based_on,
    });
  });

  it('answers null for a draft it cannot see', async () => {
    const { store, http } = setup();
    const got = store.get('nope');
    await tick();
    http.expectOne(() => true).flush([]);
    expect(await got).toBeNull();
  });

  it('saves only the working copy', async () => {
    const { store, http } = setup();
    const saved = store.save('draft-1', CONTENT);
    await tick();
    const req = http.expectOne(`${SUPABASE}/rest/v1/recipe_drafts?id=eq.draft-1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ content: CONTENT });
    req.flush(null);
    await saved;
  });

  it('puts a deleted draft back as it was', async () => {
    const { store, http } = setup();
    const deleted = store.delete('draft-1');
    await tick();
    const del = http.expectOne(`${SUPABASE}/rest/v1/recipe_drafts?id=eq.draft-1`);
    expect(del.request.method).toBe('DELETE');
    expect(del.request.headers.get('Prefer')).toBe('return=representation');
    del.flush([ROW]);
    const row = (await deleted)!;

    const restored = store.restore(row);
    await tick();
    const ins = http.expectOne(`${SUPABASE}/rest/v1/recipe_drafts`);
    expect(ins.request.method).toBe('POST');
    expect(ins.request.body.id).toBe('draft-1');
    expect(ins.request.body.created_at).toBe(ROW.created_at);
    expect(ins.request.body).not.toHaveProperty('published');
    expect(ins.request.body).toHaveProperty('published_recipe_id', null);
    ins.flush(null);
    await restored;
  });
});

describe('DraftStore.publish', () => {
  it('calls publish_draft and resolves to the slug', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'test-soup');
    await tick();
    const req = http.expectOne(`${SUPABASE}/rest/v1/rpc/publish_draft`);
    expect(req.request.body).toEqual({ p_draft_id: 'draft-1', p_slug: 'test-soup' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer owner-token');
    req.flush('test-soup');
    await tick();
    const refresh = http.expectOne('/api/refresh-recipe');
    expect(refresh.request.body).toEqual({ slug: 'test-soup' });
    expect(refresh.request.headers.get('Authorization')).toBe('Bearer owner-token');
    refresh.flush(null, { status: 204, statusText: 'No Content' });
    expect(await published).toBe('test-soup');
  });

  it('saves the content with its amounts linked before publishing it', async () => {
    const { store, http } = setup();
    const content = {
      ...CONTENT,
      steps: [{ ...CONTENT.steps[0], text: 'Rinse 1 cup test lentils.' }],
    };
    const published = store.publish('draft-1', 'test-soup', content);
    await tick();
    const save = http.expectOne(`${SUPABASE}/rest/v1/recipe_drafts?id=eq.draft-1`);
    expect(save.request.method).toBe('PATCH');
    expect(save.request.body.content.steps[0].text).toBe('Rinse {lentil} test lentils.');
    expect(save.request.body.content.ingredients[0].key).toBe('lentil');
    save.flush(null, { status: 204, statusText: 'No Content' });
    await tick();
    http.expectOne(`${SUPABASE}/rest/v1/rpc/publish_draft`).flush('test-soup');
    await tick();
    http.expectOne('/api/refresh-recipe').flush(null, { status: 204, statusText: 'No Content' });
    expect(await published).toBe('test-soup');
  });

  it('opens a draft with amounts in braces as words', () => {
    const linked = {
      ...ROW,
      content: {
        ...CONTENT,
        ingredients: [{ ...CONTENT.ingredients[0], key: 'lentils' }],
        steps: [{ ...CONTENT.steps[0], text: 'Rinse {lentils}.' }],
      },
    };
    expect(toDraft(linked).content.steps[0].text).toBe('Rinse 1 cup.');
  });

  it('still reports the publish when clearing the cached page fails', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'test-soup');
    await tick();
    http.expectOne(`${SUPABASE}/rest/v1/rpc/publish_draft`).flush('test-soup');
    await tick();
    http.expectOne('/api/refresh-recipe').flush({}, { status: 502, statusText: 'Bad Gateway' });
    expect(await published).toBe('test-soup');
  });

  it('passes the database refusal through, with its reason', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'taken-soup');
    await tick();
    http
      .expectOne(`${SUPABASE}/rest/v1/rpc/publish_draft`)
      .flush(
        { code: 'P0001', message: 'That link is already taken', hint: 'slug_taken' },
        { status: 400, statusText: 'Bad Request' },
      );
    await expect(published).rejects.toBeInstanceOf(PublishError);
    await expect(published).rejects.toMatchObject({
      reason: 'slug_taken',
      message: 'That link is already taken',
    });
  });

  it('passes a refusal for a non-admin through, so it isn’t shown as a retry', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'x');
    await tick();
    http
      .expectOne(`${SUPABASE}/rest/v1/rpc/publish_draft`)
      .flush(
        { code: 'P0001', message: 'Only an admin can publish', hint: 'not_admin' },
        { status: 400, statusText: 'Bad Request' },
      );
    await expect(published).rejects.toMatchObject({
      reason: 'not_admin',
      message: 'Only an admin can publish',
    });
  });

  it('reports anything else as unavailable', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'x');
    await tick();
    http.expectOne(() => true).flush({}, { status: 500, statusText: 'Error' });
    await expect(published).rejects.toMatchObject({ reason: 'unavailable' });
  });

  it('says so when offline', async () => {
    const { store, http } = setup();
    const published = store.publish('draft-1', 'x');
    await tick();
    http.expectOne(() => true).error(new ProgressEvent('error'));
    await expect(published).rejects.toMatchObject({
      reason: 'unavailable',
      message: 'You’re offline. Publish when you’re connected.',
    });
  });

  it('asks whether a slug is free', async () => {
    const { store, http } = setup();
    const free = store.slugAvailable('test-soup');
    await tick();
    const req = http.expectOne(`${SUPABASE}/rest/v1/rpc/slug_available`);
    expect(req.request.body).toEqual({ p_slug: 'test-soup' });
    req.flush(false);
    expect(await free).toBe(false);
  });

  it('offers the first numbered variant of a taken slug that is free', async () => {
    const { store, http } = setup();
    const next = store.freeSlug('test-soup');
    await tick();
    http.expectOne((r) => r.body?.p_slug === 'test-soup-2').flush(false);
    await tick();
    http.expectOne((r) => r.body?.p_slug === 'test-soup-3').flush(true);
    expect(await next).toBe('test-soup-3');
  });

  it('names a published recipe by its slug', async () => {
    const { store, http } = setup();
    const found = store.recipeBySlug('test-stew');
    await tick();
    const req = http.expectOne(
      `${SUPABASE}/rest/v1/recipes?select=slug,name,created_at&slug=eq.test-stew`,
    );
    req.flush([{ slug: 'test-stew', name: 'Test Stew', created_at: '2026-11-20T08:00:00Z' }]);
    expect(await found).toEqual({
      slug: 'test-stew',
      name: 'Test Stew',
      publishedAt: '2026-11-20',
    });
  });
});

describe('slugify', () => {
  it('makes a slug the database accepts', () => {
    expect(slugify('Smoky Black-Bean Chili!')).toBe('smoky-black-bean-chili');
    expect(slugify("Crème Brûlée & Chef's Berries")).toBe('creme-brulee-and-chefs-berries');
    expect(slugify('  --  ')).toBe('');
    expect(slugify('a'.repeat(100))).toHaveLength(80);
  });
});

describe('Autosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves the newest content once the owner pauses', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const autosave = new Autosave({ save }, 'draft-1', 800);
    autosave.queue({ ...CONTENT, name: 'A' });
    autosave.queue({ ...CONTENT, name: 'AB' });
    expect(autosave.state()).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1].name).toBe('AB');
    expect(autosave.state()).toBe('saved');
  });

  it('never runs two saves at once, and sends the edit made during a save after it', async () => {
    let finish!: () => void;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((r) => (finish = r)))
      .mockResolvedValue(undefined);
    const autosave = new Autosave({ save }, 'draft-1', 10);
    autosave.queue({ ...CONTENT, name: 'first' });
    await vi.advanceTimersByTimeAsync(10);
    autosave.queue({ ...CONTENT, name: 'second' });
    const flushed = autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
    finish();
    await flushed;
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][1].name).toBe('second');
    expect(autosave.state()).toBe('saved');
  });

  it('makes every overlapping flush wait for the newest edit', async () => {
    const finishers: (() => void)[] = [];
    const save = vi.fn().mockImplementation(() => new Promise<void>((r) => finishers.push(r)));
    const autosave = new Autosave({ save }, 'draft-1', 10);
    autosave.queue({ ...CONTENT, name: 'first' });
    await vi.advanceTimersByTimeAsync(10); // the timer's save of 'first' is running
    autosave.queue({ ...CONTENT, name: 'second' });
    let publishDone = false;
    const a = autosave.flush();
    const b = autosave.flush().then(() => (publishDone = true));
    finishers[0]();
    await vi.advanceTimersByTimeAsync(0);
    // 'second' is being saved now; neither flush may have resolved yet.
    expect(save).toHaveBeenCalledTimes(2);
    expect(publishDone).toBe(false);
    finishers[1]();
    await Promise.all([a, b]);
    expect(publishDone).toBe(true);
    expect(save.mock.calls[1][1].name).toBe('second');
  });

  it('keeps a failed edit and sends it on the next flush', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const autosave = new Autosave({ save }, 'draft-1', 10);
    autosave.queue(CONTENT);
    await expect(autosave.flush()).rejects.toThrow('could not be saved');
    expect(autosave.state()).toBe('error');
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.state()).toBe('saved');
  });
});
