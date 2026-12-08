import { Routes } from '@angular/router';
import { adminGuard } from '@shared/auth/role.guard';
import { NoAccessPage } from './auth/no-access-page';
import { SignInPage } from './auth/sign-in-page';
import { leaveApp } from './leave-app';
import { SharePage } from './share/share-page';

/**
 * The household app's pages (ADR 0008). Every path keeps the URL it had before the split,
 * so bookmarks and the invite email keep working. Pages load on first visit.
 */
export const routes: Routes = [
  {
    path: 'admin',
    loadComponent: () => import('./pages/drafts-page').then((m) => m.DraftsPage),
    canActivate: [adminGuard],
    title: 'Drafts · Family Meal',
  },
  {
    path: 'admin/import',
    loadComponent: () => import('./pages/import-page').then((m) => m.ImportPage),
    canActivate: [adminGuard],
    title: 'Import a recipe · Family Meal',
  },
  {
    path: 'admin/drafts/:id',
    loadComponent: () => import('./pages/draft-page').then((m) => m.DraftPage),
    canActivate: [adminGuard],
    title: 'Draft · Family Meal',
  },
  {
    path: 'admin/drafts/:id/preview',
    loadComponent: () => import('./pages/preview-page').then((m) => m.PreviewPage),
    canActivate: [adminGuard],
    title: 'Preview · Family Meal',
  },
  {
    path: 'admin/recipes/:slug/edit',
    loadComponent: () => import('./pages/edit-recipe-page').then((m) => m.EditRecipePage),
    canActivate: [adminGuard],
    title: 'Edit recipe · Family Meal',
  },
  {
    path: 'admin/household',
    loadComponent: () => import('./household/household-page').then((m) => m.HouseholdPage),
    canActivate: [adminGuard],
    title: 'Household · Family Meal',
  },
  // The Android share sheet opens this (the admin manifest's `share_target`).
  { path: 'admin/share', component: SharePage, title: 'Import a recipe · Family Meal' },
  // Where an invite email lands (#101). Not guarded: the invite link is what signs you in.
  {
    path: 'admin/welcome',
    loadComponent: () => import('./auth/welcome-page').then((m) => m.WelcomePage),
    title: 'Welcome · Family Meal',
  },
  { path: 'admin/sign-in', component: SignInPage, title: 'Sign in · Family Meal' },
  { path: 'admin/no-access', component: NoAccessPage, title: 'Not for this account · Family Meal' },
  // Anything else is the recipe site's, or an unknown admin path.
  { path: '**', canActivate: [leaveApp], children: [] },
];
