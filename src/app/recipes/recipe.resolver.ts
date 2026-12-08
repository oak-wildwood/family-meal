import { inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RedirectCommand, ResolveFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { SITE_ORIGIN } from '@shared/site-origin';
import { JsonLdService } from './json-ld.service';
import { toJsonLd } from '@shared/recipes/recipe-json-ld';
import { RecipeStore } from '@shared/recipes/recipe-store';
import { Recipe } from '@shared/recipes/recipe.model';

/**
 * Loads the recipe from Supabase and sets JSON-LD, title and description before the
 * route activates. Doing it here, not in the component, is what puts the JSON-LD in
 * the HTML the server sends, which is the HTML AnyList reads (ADR 0002).
 *
 * An unknown slug goes Home, as an unknown path does. A failed load fails the
 * navigation, and the server answers 503 (src/server.ts).
 */
export const recipeResolver: ResolveFn<Recipe> = (route) => {
  const jsonLd = inject(JsonLdService);
  const title = inject(Title);
  const meta = inject(Meta);
  const origin = inject(SITE_ORIGIN);
  const router = inject(Router);
  const slug = route.paramMap.get('slug')!;

  return inject(RecipeStore)
    .get(slug)
    .pipe(
      map((recipe) => {
        if (!recipe) return new RedirectCommand(router.parseUrl('/'));
        jsonLd.set(toJsonLd(recipe, origin));
        title.setTitle(`${recipe.name} | Family Meal`);
        meta.updateTag({ name: 'description', content: recipe.description });
        if (recipe.image) {
          meta.updateTag({ property: 'og:image', content: new URL(recipe.image, origin).href });
        } else {
          meta.removeTag("property='og:image'");
        }
        return recipe;
      }),
    );
};
