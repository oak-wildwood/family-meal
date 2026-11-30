import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, InjectionToken, PLATFORM_ID, computed, inject, signal } from '@angular/core';

/** The browser's service worker container, or null on the server and where there is none. */
export const SERVICE_WORKER = new InjectionToken<ServiceWorkerContainer | null>('SERVICE_WORKER', {
  providedIn: 'root',
  factory: () =>
    isPlatformBrowser(inject(PLATFORM_ID)) && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : null,
});

/** Reloads the page. A token so tests can see the reload without leaving the page. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const doc = inject(DOCUMENT);
    return () => doc.location.reload();
  },
});

/** Long enough that a tap visibly registered before the button comes back. */
export const MIN_SPINNER_MS = 500;
/** If the new version hasn't taken over by now, give the button back. */
export const RELOAD_GIVE_UP_MS = 15_000;

/**
 * A new version of the app is waiting (public/sw.js). Each deploy stamps the worker
 * (scripts/stamp-sw.mjs), so the browser finds a changed worker, installs it, and
 * holds it until the reader says Update. It never reloads on its own: that could
 * land mid-recipe or mid-edit.
 *
 * Update tells the waiting worker to take over, and the page reloads once it has.
 * The spinner stays up until the page goes away; only a takeover that never comes
 * brings the button back.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  private readonly container = inject(SERVICE_WORKER);
  private readonly reloadPage = inject(RELOAD_PAGE);
  private readonly doc = inject(DOCUMENT);

  private readonly waiting = signal<ServiceWorker | null>(null);
  /** The reader tapped Update: reload whenever the new version takes over, even late. */
  private requested = false;
  /** "Later" hides the toast until the app is opened again. */
  private readonly dismissed = signal(false);

  readonly reloading = signal(false);
  readonly visible = computed(() => this.waiting() !== null && !this.dismissed());

  constructor() {
    if (this.container) void this.watch(this.container);
  }

  later(): void {
    this.dismissed.set(true);
  }

  update(): void {
    const worker = this.waiting();
    if (!worker || this.reloading()) return;
    this.reloading.set(true);
    this.requested = true;
    // Another tab already let it take over: this page only needs the reload.
    if (worker.state === 'activated' || worker.state === 'redundant') {
      this.reloadPage();
      return;
    }
    const startedAt = Date.now();
    try {
      worker.postMessage({ type: 'skip-waiting' });
      setTimeout(() => this.reloading.set(false), RELOAD_GIVE_UP_MS);
    } catch {
      this.requested = false;
      const left = Math.max(0, MIN_SPINNER_MS - (Date.now() - startedAt));
      setTimeout(() => this.reloading.set(false), left);
    }
  }

  private async watch(container: ServiceWorkerContainer): Promise<void> {
    // Resolves once a worker is active; never under `ng serve`, where none registers.
    const registration = await container.ready;

    // With no controller this is the first install, not an update: nothing to offer.
    const offer = (worker: ServiceWorker | null) => {
      if (worker && container.controller) this.waiting.set(worker);
    };
    const track = (worker: ServiceWorker | null) =>
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') offer(worker);
      });
    offer(registration.waiting);
    // The browser checks for a new worker as the page loads, so one may already be installing.
    track(registration.installing);
    registration.addEventListener('updatefound', () => track(registration.installing));

    // Only the tab that asked reloads; another tab's Update leaves this one alone. The
    // give-up timer only returns the button, so a takeover that comes late still reloads.
    container.addEventListener('controllerchange', () => {
      if (this.requested) this.reloadPage();
    });

    // An installed app can stay open for days, so look again each time it comes back.
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.visibilityState !== 'visible') return;
      this.dismissed.set(false);
      // Offline or on a captive portal update() rejects; the next visit tries again.
      if (navigator.onLine) registration.update().catch(() => undefined);
    });
  }
}
