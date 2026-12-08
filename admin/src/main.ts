import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

// The household app's own worker (admin/public/sw.js), scoped to /admin/ so it controls
// these pages and never the recipe site's (ADR 0008). Not under `ng serve`.
if (!isDevMode() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/admin/sw.js', { scope: '/admin/' })
      .catch((err) => console.error('Service worker registration failed', err));
  });
}
