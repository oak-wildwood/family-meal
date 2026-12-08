import { TestBed } from '@angular/core/testing';
import {
  AppUpdate,
  MIN_SPINNER_MS,
  RELOAD_GIVE_UP_MS,
  RELOAD_PAGE,
  SERVICE_WORKER,
} from './app-update';

/** A worker that records what the page sends it. */
class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installed';
  readonly sent: unknown[] = [];
  failPost = false;
  postMessage(message: unknown): void {
    if (this.failPost) throw new Error('gone');
    this.sent.push(message);
  }
  becomes(state: ServiceWorkerState): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  update(): Promise<void> {
    this.updates++;
    return Promise.resolve();
  }
}

class FakeContainer extends EventTarget {
  controller: object | null = {};
  readonly registration = new FakeRegistration();
  readonly ready = Promise.resolve(this.registration);
}

/** Lets the service's `await container.ready` and its listeners run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function setup(container: FakeContainer | null = new FakeContainer()) {
  const reload = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SERVICE_WORKER, useValue: container },
      { provide: RELOAD_PAGE, useValue: reload },
    ],
  });
  return { app: TestBed.inject(AppUpdate), container: container!, reload };
}

/** A new version found while the page is open: installing, then installed. */
async function newVersion(container: FakeContainer) {
  const worker = new FakeWorker();
  worker.state = 'installing';
  container.registration.installing = worker;
  container.registration.dispatchEvent(new Event('updatefound'));
  worker.becomes('installed');
  await settle();
  return worker;
}

describe('AppUpdate', () => {
  afterEach(() => vi.useRealTimers());

  it('stays hidden with no service worker, as on the server', () => {
    const { app } = setup(null);
    expect(app.visible()).toBe(false);
  });

  it('offers a version that was already waiting when the page loaded', async () => {
    const container = new FakeContainer();
    container.registration.waiting = new FakeWorker();
    const { app } = setup(container);
    await settle();
    expect(app.visible()).toBe(true);
  });

  it('offers a version that installs while the page is open', async () => {
    const { app, container } = setup();
    await settle();
    expect(app.visible()).toBe(false);
    await newVersion(container);
    expect(app.visible()).toBe(true);
  });

  it('offers a version that was already installing when the page loaded', async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    worker.state = 'installing';
    container.registration.installing = worker;
    const { app } = setup(container);
    await settle();
    worker.becomes('installed');
    expect(app.visible()).toBe(true);
  });

  it('offers nothing on the first install, when no worker controls the page yet', async () => {
    const container = new FakeContainer();
    container.controller = null;
    container.registration.waiting = new FakeWorker();
    const { app } = setup(container);
    await settle();
    expect(app.visible()).toBe(false);
  });

  it('hides on Later and comes back when the app is opened again', async () => {
    const { app, container } = setup();
    await settle();
    await newVersion(container);
    app.later();
    expect(app.visible()).toBe(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(app.visible()).toBe(true);
  });

  it('checks for a new version when the app comes back into view', async () => {
    const { container } = setup();
    await settle();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(container.registration.updates).toBe(1);
  });

  it('on Update, tells the worker to take over and reloads once it has', async () => {
    const { app, container, reload } = setup();
    await settle();
    const worker = await newVersion(container);
    app.update();
    expect(worker.sent).toEqual([{ type: 'skip-waiting' }]);
    expect(app.reloading()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload when another tab's Update hands over", async () => {
    const { container, reload } = setup();
    await settle();
    await newVersion(container);
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });

  it('just reloads when another tab already let the new version take over', async () => {
    const { app, container, reload } = setup();
    await settle();
    const worker = await newVersion(container);
    worker.becomes('activated');
    app.update();
    expect(worker.sent).toEqual([]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores a second tap while it is reloading', async () => {
    const { app, container } = setup();
    await settle();
    const worker = await newVersion(container);
    app.update();
    app.update();
    expect(worker.sent.length).toBe(1);
  });

  it('gives the button back if the takeover never comes', async () => {
    const { app, container } = setup();
    await settle();
    await newVersion(container);
    vi.useFakeTimers();
    app.update();
    vi.advanceTimersByTime(RELOAD_GIVE_UP_MS - 1);
    expect(app.reloading()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(app.reloading()).toBe(false);
  });

  it('still reloads when the takeover comes after the button is given back', async () => {
    const { app, container, reload } = setup();
    await settle();
    await newVersion(container);
    vi.useFakeTimers();
    app.update();
    vi.advanceTimersByTime(RELOAD_GIVE_UP_MS);
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the spinner up briefly when the worker is gone', async () => {
    const { app, container } = setup();
    await settle();
    const worker = await newVersion(container);
    worker.failPost = true;
    vi.useFakeTimers();
    app.update();
    expect(app.reloading()).toBe(true);
    vi.advanceTimersByTime(MIN_SPINNER_MS);
    expect(app.reloading()).toBe(false);
  });
});
