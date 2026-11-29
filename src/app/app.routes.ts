import { Routes } from '@angular/router';
import { SignInPage } from './auth/sign-in-page';
import { CookMode } from './cook-mode/cook-mode';
import { RecipeList } from './recipe-list/recipe-list';
import { RecipePage } from './recipes/recipe-page/recipe-page';
import { recipeResolver } from './recipes/recipe.resolver';
import { SharePage } from './share/share-page';

export const routes: Routes = [
  { path: '', component: RecipeList, title: 'Family Meal' },
  { path: 'recipes/:slug', component: RecipePage, resolve: { recipe: recipeResolver } },
  { path: 'recipes/:slug/cook', component: CookMode, resolve: { recipe: recipeResolver } },
  // The Android share sheet opens this (manifest `share_target`).
  { path: 'share', component: SharePage, title: 'Import a recipe · Family Meal' },
  // The owner's pages (#61). Drafts, import and publish join these in #68, behind ownerGuard.
  { path: 'admin/sign-in', component: SignInPage, title: 'Sign in · Family Meal' },
  { path: '**', redirectTo: '' },
];
