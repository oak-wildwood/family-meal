import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { RecipeStore } from './app/recipes/recipe-store';

const app = bootstrapApplication(App, appConfig);
app.catch((err) => console.error(err));

// Installable + offline (public/sw.js). Not under `ng serve`, where a cached
// page would hide the change you just made.
if (!isDevMode() && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      // The worker can't know where the recipes live, so the page tells it on every
      // load, which also saves any recipe added since the last visit.
      const sync = (await app).injector.get(RecipeStore).offlineSync();
      (registration.active ?? navigator.serviceWorker.controller)?.postMessage({
        type: 'save-recipes',
        ...sync,
      });
    } catch (err) {
      console.error('Service worker registration failed', err);
    }
  });
}
