import { Routes } from '@angular/router';
import { NoAccessPage } from './auth/no-access-page';
import { adminGuard } from '@shared/auth/role.guard';
import { SignInPage } from './auth/sign-in-page';
import { CookMode } from './cook-mode/cook-mode';
import { RecipeList } from './recipe-list/recipe-list';
import { RecipePage } from '@shared/recipes/recipe-page/recipe-page';
import { recipeResolver } from './recipes/recipe.resolver';
import { SharePage } from './share/share-page';

export const routes: Routes = [
  { path: '', component: RecipeList, title: 'Family Meal' },
  { path: 'recipes/:slug', component: RecipePage, resolve: { recipe: recipeResolver } },
  { path: 'recipes/:slug/cook', component: CookMode, resolve: { recipe: recipeResolver } },
  // The Android share sheet opens this (manifest `share_target`).
  { path: 'share', component: SharePage, title: 'Import a recipe · Family Meal' },
  // The admin's pages (#61, #68), behind sign-in and the admin role (ADR 0007). They render
  // in the browser only, and load on first visit, so the public pages don't carry them.
  {
    path: 'admin',
    loadComponent: () => import('./admin/drafts-page').then((m) => m.DraftsPage),
    canActivate: [adminGuard],
    title: 'Drafts · Family Meal',
  },
  {
    path: 'admin/import',
    loadComponent: () => import('./admin/import-page').then((m) => m.ImportPage),
    canActivate: [adminGuard],
    title: 'Import a recipe · Family Meal',
  },
  {
    path: 'admin/drafts/:id',
    loadComponent: () => import('./admin/draft-page').then((m) => m.DraftPage),
    canActivate: [adminGuard],
    title: 'Draft · Family Meal',
  },
  {
    path: 'admin/drafts/:id/preview',
    loadComponent: () => import('./admin/preview-page').then((m) => m.PreviewPage),
    canActivate: [adminGuard],
    title: 'Preview · Family Meal',
  },
  {
    path: 'admin/recipes/:slug/edit',
    loadComponent: () => import('./admin/edit-recipe-page').then((m) => m.EditRecipePage),
    canActivate: [adminGuard],
    title: 'Edit recipe · Family Meal',
  },
  {
    path: 'admin/household',
    loadComponent: () => import('./household/household-page').then((m) => m.HouseholdPage),
    canActivate: [adminGuard],
    title: 'Household · Family Meal',
  },
  // Where an invite email lands (#101). Not guarded: the invite link is what signs you in.
  {
    path: 'admin/welcome',
    loadComponent: () => import('./auth/welcome-page').then((m) => m.WelcomePage),
    title: 'Welcome · Family Meal',
  },
  { path: 'admin/sign-in', component: SignInPage, title: 'Sign in · Family Meal' },
  { path: 'admin/no-access', component: NoAccessPage, title: 'Not for this account · Family Meal' },
  { path: '**', redirectTo: '' },
];
