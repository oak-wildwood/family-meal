import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { SUPABASE_CONFIG } from '../../supabase-config';
import { ScaleChoice, asChoice } from './scale-recipe';

/** A size as two columns, as `recipe_scales` and `plan_meals` store it. Null for 1x. */
export function scaleColumns(choice: ScaleChoice):
  | { factor: number; quarts: null }
  | {
      factor: null;
      quarts: number;
    }
  | null {
  const c = asChoice(choice);
  if (typeof c === 'object' && 'quarts' in c) return { factor: null, quarts: c.quarts };
  const factor = typeof c === 'number' ? c : c.factor;
  return factor === 1 ? null : { factor, quarts: null };
}

/** The size two columns hold; 1x when neither is set. Postgres numerics may come as text. */
export function scaleFromColumns(
  factor: number | string | null | undefined,
  quarts: number | string | null | undefined,
): ScaleChoice {
  if (quarts != null) return asChoice({ quarts: Number(quarts) });
  if (factor != null) return asChoice(Number(factor));
  return 1;
}

/**
 * The size a signed-in person last chose for each recipe (`recipe_scales`), so a recipe opens
 * at it next time. Signed out, every recipe is 1x and nothing is saved. Only the browser has
 * a session, so the server always renders 1x.
 */
@Injectable({ providedIn: 'root' })
export class ScaleMemory {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly config = inject(SUPABASE_CONFIG);

  /** The size this person chose for the recipe, or 1x. Never throws: a failure reads as 1x. */
  async recall(slug: string): Promise<ScaleChoice> {
    if (!this.auth.session()) return 1;
    try {
      const rows = await firstValueFrom(
        this.http.get<{ factor: number | null; quarts: number | null }[]>(
          this.url(
            `recipe_scales?select=factor,quarts,recipes!inner(slug)` +
              `&recipes.slug=eq.${encodeURIComponent(slug)}&limit=1`,
          ),
          { headers: await this.auth.headers() },
        ),
      );
      return rows[0] ? scaleFromColumns(rows[0].factor, rows[0].quarts) : 1;
    } catch {
      return 1;
    }
  }

  /**
   * Saves the size for this person; 1x clears it. Best-effort, like `recall`: it never
   * throws, and answers whether the size was saved (false when signed out, offline or the
   * recipe is gone), so a caller can fire it and move on.
   */
  async remember(slug: string, choice: ScaleChoice): Promise<boolean> {
    if (!this.auth.session()) return false;
    try {
      const headers = await this.auth.headers();
      const [recipe] = await firstValueFrom(
        this.http.get<{ id: string }[]>(
          this.url(`recipes?select=id&slug=eq.${encodeURIComponent(slug)}&limit=1`),
          { headers },
        ),
      );
      if (!recipe) return false;
      const columns = scaleColumns(choice);
      await firstValueFrom(
        columns
          ? this.http.post(
              this.url('recipe_scales?on_conflict=user_id,recipe_id'),
              { recipe_id: recipe.id, ...columns, updated_at: new Date().toISOString() },
              { headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' } },
            )
          : this.http.delete(this.url(`recipe_scales?recipe_id=eq.${recipe.id}`), { headers }),
      );
      return true;
    } catch {
      return false;
    }
  }

  private url(path: string): string {
    return `${this.config.url}/rest/v1/${path}`;
  }
}
