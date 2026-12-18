import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@shared/auth/auth.service';
import { scaleFromColumns } from '@shared/recipes/scaling/scale-memory';
import type { ScaleChoice } from '@shared/recipes/scaling/scale-recipe';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import {
  GoTo,
  GroceryRow,
  IngredientName,
  Kitchen,
  PantryItem,
  PantryPlace,
  PantryState,
  PlanMeal,
  PlanRecipe,
} from './kitchen.model';

/** One change to send: a PostgREST request, kept as data so it can wait in the outbox. */
export interface KitchenOp {
  method: 'POST' | 'PATCH' | 'DELETE';
  /** Path under /rest/v1/, query included. */
  path: string;
  body?: unknown;
}

/** How long a cooked meal counts toward "last had" and History. */
const HISTORY_DAYS = 400;

interface MealRow {
  id: string;
  recipe_id: string | null;
  go_to_id: string | null;
  position: number;
  lunch: boolean;
  has_leftovers: boolean;
  leftover_servings: number | null;
  cooked_at: string | null;
  leftovers_eaten_at: string | null;
  archived_at: string | null;
  created_at: string;
  scale_factor: number | string | null;
  scale_quarts: number | string | null;
}

/** Reads and writes the household's kitchen tables over Supabase REST, as the signed-in user. */
@Injectable({ providedIn: 'root' })
export class KitchenApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly config = inject(SUPABASE_CONFIG);

  async load(now = new Date()): Promise<Kitchen> {
    const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000).toISOString();
    const [household] = await this.get<{ id: string }[]>('households?select=id&limit=1');
    const [ingredients, recipes, goTos, ideas, meals, pantry, groceries] = await Promise.all([
      household
        ? this.get<{ id: string; name: string; is_staple: boolean }[]>(
            `ingredients?select=id,name,is_staple&household_id=eq.${household.id}&order=name.asc`,
          )
        : Promise.resolve([]),
      // Recipes are public, so scope them to this household like its ingredients.
      household
        ? this.get<
            {
              id: string;
              slug: string;
              name: string;
              tags: string[];
              leftover_meals: number;
              recipe_ingredients: { ingredient_id: string }[];
            }[]
          >(
            `recipes?select=id,slug,name,tags,leftover_meals,recipe_ingredients(ingredient_id)&household_id=eq.${household.id}&order=name.asc`,
          )
        : Promise.resolve([]),
      this.get<
        {
          id: string;
          name: string;
          note: string | null;
          go_to_ingredients: { ingredient_id: string }[];
        }[]
      >('go_tos?select=id,name,note,go_to_ingredients(ingredient_id)&order=name.asc'),
      this.get<{ recipe_id: string }[]>('idea_recipes?select=recipe_id&order=added_at.asc'),
      this.get<MealRow[]>(
        'plan_meals?select=id,recipe_id,go_to_id,position,lunch,has_leftovers,leftover_servings,' +
          'cooked_at,leftovers_eaten_at,archived_at,created_at,scale_factor,scale_quarts' +
          `&or=(archived_at.is.null,cooked_at.gte.${encodeURIComponent(since)})&order=position.asc`,
      ),
      this.get<{ id: string; ingredient_id: string; state: PantryState; place: PantryPlace }[]>(
        'pantry_items?select=id,ingredient_id,state,place',
      ),
      this.get<
        {
          id: string;
          ingredient_id: string | null;
          name: string;
          added_by_hand: boolean;
          ticked_at: string | null;
          created_at: string;
        }[]
      >(
        'grocery_items?select=id,ingredient_id,name,added_by_hand,ticked_at,created_at&order=created_at.asc',
      ),
    ]);
    return {
      ingredients: ingredients.map((i): IngredientName => ({
        id: i.id,
        name: i.name,
        isStaple: i.is_staple,
      })),
      recipes: recipes.map((r): PlanRecipe => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        tags: r.tags ?? [],
        leftoverMeals: r.leftover_meals ?? 0,
        ingredientIds: (r.recipe_ingredients ?? []).map((l) => l.ingredient_id),
      })),
      goTos: goTos.map((g): GoTo => ({
        id: g.id,
        name: g.name,
        note: g.note,
        ingredientIds: (g.go_to_ingredients ?? []).map((l) => l.ingredient_id),
      })),
      ideas: ideas.map((i) => i.recipe_id),
      meals: meals.map(toMeal),
      pantry: pantry.map((p): PantryItem => ({
        id: p.id,
        ingredientId: p.ingredient_id,
        state: p.state,
        place: p.place,
      })),
      groceries: groceries.map((g): GroceryRow => ({
        id: g.id,
        ingredientId: g.ingredient_id,
        name: g.name,
        addedByHand: g.added_by_hand,
        tickedAt: g.ticked_at,
        createdAt: g.created_at,
      })),
    };
  }

  /** Sends one change. Throws the HttpErrorResponse when it fails (status 0 when offline). */
  async send(op: KitchenOp): Promise<void> {
    await firstValueFrom(
      this.http.request(op.method, this.url(op.path), {
        body: op.body,
        headers: { ...(await this.auth.headers()), Prefer: 'return=minimal' },
      }),
    );
  }

  private async get<T>(path: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(this.url(path), { headers: await this.auth.headers() }));
  }

  private url(path: string): string {
    return `${this.config.url}/rest/v1/${path}`;
  }
}

function toMeal(r: MealRow): PlanMeal {
  return {
    id: r.id,
    recipeId: r.recipe_id,
    goToId: r.go_to_id,
    position: r.position,
    lunch: r.lunch,
    hasLeftovers: r.has_leftovers,
    leftoverServings: r.leftover_servings,
    cookedAt: r.cooked_at,
    leftoversEatenAt: r.leftovers_eaten_at,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    ...scaleOf(r),
  };
}

/** `id=eq.<id>`, encoded. */
export function byId(id: string): string {
  return `id=eq.${encodeURIComponent(id)}`;
}

/** The meal's size, or nothing for the recipe as written. */
function scaleOf(r: MealRow): { scale?: ScaleChoice } {
  const scale = scaleFromColumns(r.scale_factor, r.scale_quarts);
  return scale === 1 ? {} : { scale };
}
