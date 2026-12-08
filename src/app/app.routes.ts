import { Routes } from '@angular/router';
import { RecipePage } from '@shared/recipes/recipe-page/recipe-page';
import { CookMode } from './cook-mode/cook-mode';
import { RecipeList } from './recipe-list/recipe-list';
import { recipeResolver } from './recipes/recipe.resolver';
import { ShareForward } from './share-forward/share-forward';

/**
 * The public recipe site. The household's pages are the admin app's (ADR 0008), served at
 * /admin/ from its own build; a link there is a full page load, never a router navigation.
 */
export const routes: Routes = [
  { path: '', component: RecipeList, title: 'Family Meal' },
  { path: 'recipes/:slug', component: RecipePage, resolve: { recipe: recipeResolver } },
  { path: 'recipes/:slug/cook', component: CookMode, resolve: { recipe: recipeResolver } },
  // Phones that installed the site before the split still share to /share; send them on.
  { path: 'share', component: ShareForward, title: 'Import a recipe · Family Meal' },
  { path: '**', redirectTo: '' },
];
