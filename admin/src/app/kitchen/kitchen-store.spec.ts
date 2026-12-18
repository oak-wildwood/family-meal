import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenApi, KitchenOp } from './kitchen-api';
import { EMPTY_KITCHEN, Kitchen } from './kitchen.model';
import { KitchenStore } from './kitchen-store';
import { groceryList } from './groceries';

const base: Kitchen = {
  ...EMPTY_KITCHEN,
  ingredients: [{ id: 'lemon', name: 'lemons', isStaple: false }],
  recipes: [
    {
      id: 'r1',
      slug: 's',
      name: 'Sheet-pan salmon',
      tags: [],
      leftoverMeals: 2,
      ingredientIds: ['lemon'],
    },
  ],
};

class FakeApi {
  sent: KitchenOp[] = [];
  fail: 'offline' | 'refuse' | null = null;
  kitchen: Kitchen = base;
  async load(): Promise<Kitchen> {
    if (this.fail === 'offline') throw new HttpErrorResponse({ status: 0 });
    return structuredClone(this.kitchen);
  }
  async send(op: KitchenOp): Promise<void> {
    if (this.fail === 'offline') throw new HttpErrorResponse({ status: 0 });
    if (this.fail === 'refuse') throw new HttpErrorResponse({ status: 403 });
    this.sent.push(op);
  }
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('KitchenStore', () => {
  let api: FakeApi;
  let store: KitchenStore;
  let session: ReturnType<typeof signal<{ userId: string }>>;

  beforeEach(async () => {
    localStorage.clear();
    session = signal({ userId: 'u1' });
    api = new FakeApi();
    TestBed.configureTestingModule({
      providers: [
        { provide: KitchenApi, useValue: api },
        { provide: AuthService, useValue: { session } },
      ],
    });
    store = TestBed.inject(KitchenStore);
    await store.load();
  });

  it('loads the kitchen', () => {
    expect(store.ready()).toBe(true);
    expect(store.kitchen().recipes).toHaveLength(1);
  });

  it('plans a recipe at once and saves it, guessing leftovers from the recipe', async () => {
    const id = store.addMeal({ recipeId: 'r1' });
    expect(store.kitchen().meals[0]).toMatchObject({ id, hasLeftovers: true, position: 1 });
    await settle();
    expect(api.sent[0]).toMatchObject({ method: 'POST', path: 'plan_meals' });
    expect(store.sync()).toBe('synced');
  });

  it('makes a planned meal at a size, and back at the recipe as written', async () => {
    const id = store.addMeal({ recipeId: 'r1' });
    store.setMealScale(id, { quarts: 3 });
    expect(store.kitchen().meals[0].scale).toEqual({ quarts: 3 });
    store.setMealScale(id, 1);
    expect('scale' in store.kitchen().meals[0]).toBe(false);
    await settle();
    await settle();
    expect(api.sent.filter((o) => o.method === 'PATCH').map((o) => o.body)).toEqual([
      { scale_factor: null, scale_quarts: 3 },
      { scale_factor: null, scale_quarts: null },
    ]);
  });

  it('keeps changes on the phone while offline and sends them when back online', async () => {
    api.fail = 'offline';
    store.addGrocery('Bagels');
    await settle();
    expect(store.sync()).toBe('offline');
    expect(store.pending()).toBe(1);
    expect(JSON.parse(localStorage.getItem('family-meal.kitchen.v1.u1')!).outbox).toHaveLength(1);

    api.fail = null;
    window.dispatchEvent(new Event('online'));
    await settle();
    await settle();
    expect(api.sent.map((o) => o.path)).toEqual(['grocery_items']);
    expect(store.sync()).toBe('synced');
  });

  it('drops a refused change, says so, and reloads what the database has', async () => {
    api.fail = 'refuse';
    store.addGrocery('Bagels');
    await settle();
    api.fail = null;
    await settle();
    expect(store.sync()).toBe('failed');
    expect(store.kitchen().groceries).toEqual([]);
  });

  it('ignores a load that finishes after a change it doesn’t know about', async () => {
    let finish!: (k: Kitchen) => void;
    api.load = () => new Promise<Kitchen>((r) => (finish = r));
    const loading = store.load();
    await settle();
    store.addGrocery('Bagels');
    await settle();
    finish(structuredClone(base));
    await loading;
    expect(store.kitchen().groceries.map((g) => g.name)).toEqual(['Bagels']);
  });

  it('keeps the next user’s waiting change when the user switches mid-send', async () => {
    const theirs: KitchenOp = { method: 'DELETE', path: 'grocery_items?id=eq.x' };
    localStorage.setItem(
      'family-meal.kitchen.v1.u2',
      JSON.stringify({ kitchen: base, outbox: [theirs] }),
    );
    let finish!: () => void;
    const send = api.send.bind(api);
    api.send = (op) =>
      op.path === 'grocery_items' && op.method === 'POST'
        ? new Promise<void>((r) => (finish = r))
        : send(op);
    store.addGrocery('Bagels');
    await settle();
    session.set({ userId: 'u2' });
    void store.load();
    finish();
    await settle();
    await settle();
    expect(api.sent).toContainEqual(theirs);
  });

  it('ticking a plan line marks it Have in the pantry', async () => {
    store.addMeal({ recipeId: 'r1' });
    const [line] = groceryList(store.kitchen()).sections[0].lines;
    store.tick(line);
    const k = store.kitchen();
    expect(k.groceries[0].tickedAt).toBeTruthy();
    expect(k.pantry[0]).toMatchObject({ ingredientId: 'lemon', state: 'have', place: 'fridge' });
    expect(groceryList(k).ticked.map((l) => l.name)).toEqual(['lemons']);
  });

  it('starting a new plan archives the cooked meals and keeps the rest', () => {
    const a = store.addMeal({ recipeId: 'r1' });
    const b = store.addMeal({ recipeId: 'r1' });
    store.setCooked(a, true);
    store.startNewPlan();
    const meals = store.kitchen().meals;
    expect(meals.find((m) => m.id === a)?.archivedAt).toBeTruthy();
    expect(meals.find((m) => m.id === b)?.archivedAt).toBeNull();
  });

  it('creates a go-to with the items it needs, adding new names', () => {
    store.createGoTo('Pizza night', null, ['frozen pizza', 'lemons']);
    const k = store.kitchen();
    expect(k.goTos[0].name).toBe('Pizza night');
    expect(k.ingredients.map((i) => i.name)).toEqual(['frozen pizza', 'lemons']);
    expect(k.goTos[0].ingredientIds).toHaveLength(2);
  });
});
