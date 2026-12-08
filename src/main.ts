import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { RecipeStore } from '@shared/recipes/recipe-store';

// Resolves to undefined when bootstrap fails, so that failure is logged once, here.
const app = bootstrapApplication(App, appConfig).catch((err) => {
  console.error(err);
  return undefined;
});

// Installable + offline (public/sw.js). Not under `ng serve`, where a cached
// page would hide the change you just made.
if (!isDevMode() && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    let registration: ServiceWorkerRegistration;
    try {
      registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    } catch (err) {
      console.error('Service worker registration failed', err);
      return;
    }
    // The worker can't know where the recipes live, so the page tells it on every
    // load, which also saves any recipe added since the last visit. Without a
    // running app there is nothing to tell it.
    const appRef = await app;
    if (!appRef) return;
    try {
      const sync = appRef.injector.get(RecipeStore).offlineSync();
      (registration.active ?? navigator.serviceWorker.controller)?.postMessage({
        type: 'save-recipes',
        ...sync,
      });
    } catch (err) {
      console.error('Could not ask the service worker to save recipes', err);
    }
  });
}
