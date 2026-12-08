import {
  ApplicationConfig,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { APP_BASE_HREF } from '@angular/common';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { loadSupabaseConfig } from '@shared/supabase-config';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    // index.html has <base href="/admin/"> so the built files load from /admin/. The router
    // works with whole paths instead (/admin/plan, /recipes/x), so every link keeps its URL.
    { provide: APP_BASE_HREF, useValue: '/' },
    // A static page carries no transfer state, so the Supabase config comes from /api/config.
    provideAppInitializer(loadSupabaseConfig),
  ],
};
