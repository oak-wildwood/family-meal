import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { SUPABASE_CONFIG } from '../supabase-config';
import { Ingredient, Recipe, RecipeSummary, ScaleRule, Step, Vessel } from './recipe.model';

/** The public bucket recipe photos live in (supabase/migrations). */
export const PHOTO_BUCKET = 'recipe-photos';

/** A `recipes` row with its lines and steps embedded, as PostgREST returns it. */
export interface RecipeRow {
  slug: string;
  name: string;
  description: string;
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  total_minutes: number;
  category: string | null;
  tags: string[];
  image_path: string | null;
  based_on: string | null;
  notes: string[];
  /** Missing on rows read before the scaling migration. */
  vessel?: Vessel | null;
  recipe_ingredients: IngredientRow[];
  recipe_steps: StepRow[];
}

export interface IngredientRow {
  position: number;
  /** Postgres `numeric`; PostgREST sends a JSON number. */
  qty: number | string | null;
  unit: string | null;
  item: string;
  group_name: string | null;
  key?: string | null;
  scale?: 'whole' | 'fixed' | null;
  /** Postgres `numeric`. */
  scale_min?: number | string | null;
}

export interface StepRow {
  position: number;
  title: string | null;
  text: string;
  timer_minutes: number | null;
}

/** Only what Home shows and searches. */
export type RecipeSummaryRow = Pick<RecipeRow, 'slug' | 'name' | 'tags' | 'total_minutes'> &
  Partial<Pick<RecipeRow, 'image_path'>> & {
    recipe_ingredients: Pick<IngredientRow, 'position' | 'item'>[];
  };

const RECIPE_SELECT = [
  'slug,name,description,servings,prep_minutes,cook_minutes,total_minutes',
  'category,tags,image_path,based_on,notes,vessel',
  'recipe_ingredients(position,qty,unit,item,group_name,key,scale,scale_min)',
  'recipe_steps(position,title,text,timer_minutes)',
].join(',');

const SUMMARY_SELECT = 'slug,name,tags,total_minutes,image_path,recipe_ingredients(position,item)';

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** A database row as the `Recipe` that renders both the page and the JSON-LD. */
export function toRecipe(row: RecipeRow, supabaseUrl: string): Recipe {
  const ingredients = [...row.recipe_ingredients].sort(byPosition).map((line): Ingredient => ({
    ...(line.qty != null && { qty: Number(line.qty) }),
    ...(line.unit && { unit: line.unit }),
    item: line.item,
    ...(line.group_name && { group: line.group_name }),
    ...(line.key && { key: line.key }),
    ...(scaleRule(line) && { scale: scaleRule(line) }),
  }));
  const steps = [...row.recipe_steps].sort(byPosition).map((step): Step => ({
    text: step.text,
    ...(step.title && { title: step.title }),
    ...(step.timer_minutes != null && { timerMinutes: step.timer_minutes }),
  }));
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    servings: row.servings,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    totalMinutes: row.total_minutes,
    ...(row.category && { category: row.category }),
    tags: row.tags,
    ingredients,
    steps,
    ...(row.image_path && { image: photoUrl(supabaseUrl, row.image_path) }),
    ...(row.based_on && { basedOn: row.based_on }),
    ...(row.notes.length > 0 && { notes: row.notes }),
    ...(row.vessel && { vessel: row.vessel }),
  };
}

/** The line's scale rule, or undefined for the default (linear). */
function scaleRule(line: IngredientRow): ScaleRule | undefined {
  if (line.scale_min != null) return { min: Number(line.scale_min) };
  return line.scale ?? undefined;
}

export function toSummary(row: RecipeSummaryRow, supabaseUrl?: string): RecipeSummary {
  return {
    slug: row.slug,
    name: row.name,
    tags: row.tags,
    totalMinutes: row.total_minutes,
    ingredients: [...row.recipe_ingredients].sort(byPosition).map((line) => line.item),
    ...(row.image_path && supabaseUrl && { image: photoUrl(supabaseUrl, row.image_path) }),
  };
}

/** Absolute, so an importer fetching server-side can load it. */
export function photoUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${PHOTO_BUCKET}/${encodeURI(path)}`;
}

/**
 * Reads recipes from Supabase's REST API with the anon key. The same URL is used on
 * the server and in the browser, so Angular's HTTP transfer cache hands the server's
 * response to hydration and the browser doesn't fetch it again.
 */
@Injectable({ providedIn: 'root' })
export class RecipeStore {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SUPABASE_CONFIG);

  /** `apikey` alone works with both legacy anon keys and the newer publishable keys. */
  private get headers(): Record<string, string> {
    return { apikey: this.config.anonKey };
  }

  /** The recipe, or null when no recipe has this slug. */
  get(slug: string): Observable<Recipe | null> {
    return this.http
      .get<RecipeRow[]>(this.recipeUrl(slug), { headers: this.headers })
      .pipe(map(([row]) => (row ? toRecipe(row, this.config.url) : null)));
  }

  /** For Home's httpResource; parse the response with `toSummaries`. */
  listRequest(): HttpResourceRequest {
    return { url: this.listUrl(), headers: this.headers };
  }

  /** Home's rows as summaries, with each photo's absolute URL. */
  toSummaries(rows: RecipeSummaryRow[]): RecipeSummary[] {
    return rows.map((row) => toSummary(row, this.config.url));
  }

  /**
   * What the service worker needs to save every recipe for offline use: the same URLs
   * the app requests, so the worker's copies answer them. `recipeUrl` has `__SLUG__`
   * where the slug goes.
   */
  offlineSync(): {
    listUrl: string;
    recipeUrl: string;
    photoBase: string;
    headers: Record<string, string>;
  } {
    return {
      listUrl: this.listUrl(),
      recipeUrl: this.recipeUrl('__SLUG__'),
      photoBase: photoUrl(this.config.url, ''),
      headers: this.headers,
    };
  }

  private recipeUrl(slug: string): string {
    return `${this.config.url}/rest/v1/recipes?select=${RECIPE_SELECT}&slug=eq.${encodeURIComponent(slug)}`;
  }

  private listUrl(): string {
    return `${this.config.url}/rest/v1/recipes?select=${SUMMARY_SELECT}&order=name.asc`;
  }
}
