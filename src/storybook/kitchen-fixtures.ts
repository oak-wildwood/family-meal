import { HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  EnvironmentProviders,
  provideAppInitializer,
  Provider,
  signal,
} from '@angular/core';
import { AuthService, Role } from '@shared/auth/auth.service';
import { DraftStore } from '../../admin/src/app/drafts/draft-store';
import { KitchenApi, KitchenOp } from '../../admin/src/app/kitchen/kitchen-api';
import { EMPTY_KITCHEN, Kitchen, PlanMeal } from '../../admin/src/app/kitchen/kitchen.model';

/**
 * An invented household kitchen for the plan, pantry and grocery stories: made-up recipes,
 * go-tos and pantry items, counted back from a fixed "now" so the relative words never drift.
 */
export const STORY_NOW = new Date('2026-12-08T18:00:00Z');

const ago = (days: number) => new Date(STORY_NOW.getTime() - days * 86_400_000).toISOString();

function meal(
  id: string,
  ref: { recipeId?: string; goToId?: string },
  extra: Partial<PlanMeal> = {},
): PlanMeal {
  return {
    id,
    recipeId: ref.recipeId ?? null,
    goToId: ref.goToId ?? null,
    position: 0,
    lunch: false,
    hasLeftovers: false,
    leftoverServings: null,
    cookedAt: null,
    leftoversEatenAt: null,
    archivedAt: null,
    createdAt: ago(3),
    ...extra,
  };
}

const ingredients = [
  'black beans',
  'brown lentils',
  'cheddar',
  'chicken thighs',
  'eggs',
  'frozen wontons',
  'green onions',
  'ground beef',
  'lemons',
  'long-grain rice',
  'milk',
  'olive oil',
  'peas',
  'salmon fillets',
  'salt',
  'soy sauce',
  'spaghetti',
  'tortillas',
].map((name) => ({
  id: `ing-${name.replace(/\s+/g, '-')}`,
  name,
  isStaple: name === 'salt' || name === 'olive oil',
}));

const ing = (name: string) => `ing-${name.replace(/\s+/g, '-')}`;

export const storyKitchen: Kitchen = {
  ingredients,
  recipes: [
    {
      id: 'salmon',
      slug: 'sheet-pan-salmon',
      name: 'Sheet-pan salmon',
      tags: ['quick', 'fish'],
      leftoverMeals: 0,
      ingredientIds: [ing('salmon fillets'), ing('lemons'), ing('olive oil'), ing('salt')],
    },
    {
      id: 'spaghetti',
      slug: 'spaghetti-with-meat-sauce',
      name: 'Spaghetti with meat sauce',
      tags: ['pasta'],
      leftoverMeals: 2,
      ingredientIds: [ing('spaghetti'), ing('ground beef')],
    },
    {
      id: 'fried-rice',
      slug: 'chicken-fried-rice',
      name: 'Chicken fried rice',
      tags: ['quick'],
      leftoverMeals: 1,
      ingredientIds: [
        ing('long-grain rice'),
        ing('chicken thighs'),
        ing('green onions'),
        ing('soy sauce'),
        ing('eggs'),
        ing('peas'),
      ],
    },
    {
      id: 'chili',
      slug: 'black-bean-chili',
      name: 'Black bean chili',
      tags: ['soups'],
      leftoverMeals: 3,
      ingredientIds: [ing('black beans')],
    },
    {
      id: 'lentil-soup',
      slug: 'lentil-soup',
      name: 'Lentil soup',
      tags: ['soups'],
      leftoverMeals: 2,
      ingredientIds: [ing('brown lentils')],
    },
    {
      id: 'fish-tacos',
      slug: 'fish-tacos',
      name: 'Fish tacos',
      tags: ['fish'],
      leftoverMeals: 0,
      ingredientIds: [ing('tortillas'), ing('lemons')],
    },
    {
      id: 'curry',
      slug: 'chicken-curry',
      name: 'Chicken curry',
      tags: [],
      leftoverMeals: 2,
      ingredientIds: [ing('chicken thighs')],
    },
    {
      id: 'gnocchi',
      slug: 'sheet-pan-gnocchi',
      name: 'Sheet-pan gnocchi',
      tags: ['quick'],
      leftoverMeals: 0,
      ingredientIds: [],
    },
  ],
  goTos: [
    { id: 'pizza', name: 'Pizza night', note: null, ingredientIds: [] },
    {
      id: 'bfd',
      name: 'Breakfast for dinner',
      note: 'eggs and toast',
      ingredientIds: [ing('eggs')],
    },
    {
      id: 'wontons',
      name: 'Wonton soup',
      note: 'frozen wontons',
      ingredientIds: [ing('frozen wontons')],
    },
  ],
  ideas: ['lentil-soup', 'fish-tacos', 'curry', 'gnocchi'],
  meals: [
    meal('m1', { recipeId: 'salmon' }, { position: 1 }),
    meal('m2', { recipeId: 'spaghetti' }, { position: 2, hasLeftovers: true, leftoverServings: 4 }),
    meal('m3', { goToId: 'pizza' }, { position: 3 }),
    meal('m4', { recipeId: 'fried-rice' }, { position: 4, lunch: true, hasLeftovers: true }),
    meal(
      'm5',
      { recipeId: 'chili' },
      { cookedAt: ago(1), hasLeftovers: true, leftoverServings: 3 },
    ),
    meal('m6', { goToId: 'wontons' }, { cookedAt: ago(2) }),
    meal('h1', { goToId: 'pizza' }, { cookedAt: ago(9), archivedAt: ago(5) }),
    meal(
      'h2',
      { recipeId: 'curry' },
      { cookedAt: ago(10), archivedAt: ago(5), hasLeftovers: true, leftoversEatenAt: ago(8) },
    ),
    meal('h3', { recipeId: 'fish-tacos' }, { cookedAt: ago(42), archivedAt: ago(40) }),
    meal(
      'h4',
      { recipeId: 'spaghetti' },
      { cookedAt: ago(15), archivedAt: ago(12), hasLeftovers: true, leftoversEatenAt: ago(13) },
    ),
    meal('h5', { recipeId: 'gnocchi' }, { cookedAt: ago(17), archivedAt: ago(12) }),
    meal('h6', { recipeId: 'lentil-soup' }, { cookedAt: ago(62), archivedAt: ago(60) }),
    meal('h7', { goToId: 'bfd' }, { cookedAt: ago(22), archivedAt: ago(19) }),
    meal('h8', { recipeId: 'salmon' }, { cookedAt: ago(36), archivedAt: ago(33) }),
  ],
  pantry: [
    { id: 'p1', ingredientId: ing('salmon fillets'), state: 'have', place: 'fridge' },
    { id: 'p2', ingredientId: ing('lemons'), state: 'out', place: 'fridge' },
    { id: 'p3', ingredientId: ing('milk'), state: 'low', place: 'fridge' },
    { id: 'p4', ingredientId: ing('cheddar'), state: 'have', place: 'fridge' },
    { id: 'p5', ingredientId: ing('frozen wontons'), state: 'low', place: 'freezer' },
    { id: 'p6', ingredientId: ing('peas'), state: 'have', place: 'freezer' },
    { id: 'p7', ingredientId: ing('spaghetti'), state: 'have', place: 'pantry' },
    { id: 'p8', ingredientId: ing('soy sauce'), state: 'low', place: 'pantry' },
    { id: 'p9', ingredientId: ing('long-grain rice'), state: 'out', place: 'pantry' },
    { id: 'p10', ingredientId: ing('brown lentils'), state: 'have', place: 'pantry' },
    { id: 'p11', ingredientId: ing('ground beef'), state: 'have', place: 'fridge' },
    { id: 'p12', ingredientId: ing('eggs'), state: 'have', place: 'fridge' },
    { id: 'p13', ingredientId: ing('chicken thighs'), state: 'have', place: 'freezer' },
  ],
  groceries: [
    {
      id: 'g1',
      ingredientId: null,
      name: 'Bagels',
      addedByHand: true,
      tickedAt: null,
      createdAt: ago(1),
    },
    {
      id: 'g2',
      ingredientId: null,
      name: 'Cereal',
      addedByHand: true,
      tickedAt: null,
      createdAt: ago(1),
    },
    {
      id: 'g3',
      ingredientId: null,
      name: 'Paper towels',
      addedByHand: true,
      tickedAt: ago(0),
      createdAt: ago(1),
    },
  ],
};

/** The same household with nothing planned: the last plan rolled into History. */
export const emptyPlanKitchen: Kitchen = {
  ...storyKitchen,
  meals: storyKitchen.meals
    .filter((m) => m.cookedAt)
    .map((m) => ({
      ...m,
      archivedAt: m.archivedAt ?? ago(2),
      leftoversEatenAt: m.leftoversEatenAt ?? ago(1),
    })),
};

/** Every planned dinner cooked. */
export const allCookedKitchen: Kitchen = {
  ...storyKitchen,
  meals: storyKitchen.meals.map((m) =>
    m.archivedAt || m.cookedAt ? m : { ...m, cookedAt: ago(0) },
  ),
};

export const emptyKitchen: Kitchen = {
  ...EMPTY_KITCHEN,
  recipes: storyKitchen.recipes,
  ingredients,
};

/**
 * Providers for a household story: a kitchen that loads `kitchen` and saves nothing (or fails
 * like a phone with no signal), signed in with `role`.
 */
export function kitchenProviders(
  kitchen: Kitchen,
  { role = 'admin', offline = false }: { role?: Role; offline?: boolean } = {},
): (Provider | EnvironmentProviders)[] {
  const userId = `story-${role}`;
  const session = signal({ userId });
  // What this "phone" saved last time: the same kitchen, and offline, one change still to send.
  const outbox: KitchenOp[] = offline
    ? [
        {
          method: 'PATCH',
          path: 'grocery_items?id=eq.g1',
          body: { ticked_at: STORY_NOW.toISOString() },
        },
      ]
    : [];
  return [
    // Written when the story (or test) starts, not when its file loads, so stories that share
    // a role don't overwrite each other's saved copy.
    provideAppInitializer(() =>
      localStorage.setItem(`family-meal.kitchen.v1.${userId}`, JSON.stringify({ kitchen, outbox })),
    ),
    {
      provide: KitchenApi,
      useValue: {
        load: async () => {
          if (offline) throw new HttpErrorResponse({ status: 0 });
          return structuredClone(kitchen);
        },
        send: async (_op: KitchenOp) => {
          if (offline) throw new HttpErrorResponse({ status: 0 });
        },
      },
    },
    // "Make it a recipe" on a go-to; stories never open the draft page.
    { provide: DraftStore, useValue: { promoteGoTo: async () => 'story-draft' } },
    {
      provide: AuthService,
      useValue: {
        session,
        role: computed(() => role),
        signedIn: computed(() => true),
        signOut: async () => undefined,
      },
    },
  ];
}
