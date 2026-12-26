import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { formatClock, formatMinutes, groupIngredients } from '@shared/recipes/display';
import { Ingredient, Recipe } from '@shared/recipes/recipe.model';
import { parseScale, scaleRecipe } from '@shared/recipes/scaling/scale-recipe';
import { stepTimerMinutes } from '@shared/recipes/step-timer';
import * as T from './cook-timers';
import { stepIngredients } from './step-ingredients';
import { recallTimers, rememberTimers } from './timer-memory';

/**
 * One step at a time, big enough to read from the counter. Everything here is
 * client-side on top of the prerendered page; the JSON-LD still comes from the
 * route resolver.
 *
 * Timers belong to their step and keep running when you move on, since "roast
 * 25 minutes" usually overlaps the next steps. A strip shows timers on other steps.
 * They also survive leaving cook mode or a reload (see timer-memory).
 *
 * Each step lists the ingredients it uses, with amounts, matched from the step text
 * (see stepIngredients). The full list opens as a sheet over the current step, so
 * checking an amount the match missed never loses your place.
 */
@Component({
  selector: 'app-cook-mode',
  imports: [RouterLink],
  templateUrl: './cook-mode.html',
  styleUrl: './cook-mode.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)', '(document:click)': 'onAnyTap()' },
})
export class CookMode {
  private readonly document = inject(DOCUMENT);

  /** Bound from the route's `recipe` resolver via withComponentInputBinding. */
  readonly recipe = input.required<Recipe>();

  protected readonly index = signal(0);
  protected readonly timers = signal<T.Timers>({});
  private readonly now = signal(Date.now());
  /** Set once the browser grants a screen wake lock. */
  protected readonly screenStaysOn = signal(false);

  protected readonly groups = computed(() => groupIngredients(this.recipe().ingredients));
  /** Ingredients each step uses, worked out once per recipe. */
  private readonly perStep = computed(() =>
    stepIngredients(
      this.recipe().ingredients,
      this.recipe().steps.map((step, i) => ({ ...step, text: this.texts()[i] })),
    ),
  );
  /**
   * The size to cook, from the link (`?scale=2/3`, `?scale=3qt`), as the recipe page's
   * Start cooking passes it. Absent means the recipe as written.
   */
  readonly scale = input<string>();
  private readonly scaled = computed(() => scaleRecipe(this.recipe(), parseScale(this.scale())));
  /** Each line at that size, by the line it scales. */
  private readonly lines = computed(
    () => new Map(this.scaled().ingredients.map((s) => [s.line, s] as const)),
  );
  /** Each step's text with its amounts filled in. */
  private readonly texts = computed(() => this.scaled().steps.map((s) => s.text));
  protected readonly currentText = computed(() => this.texts()[this.index()]);
  protected readonly uses = computed(() => {
    const lines = this.perStep()[this.index()];
    // Butter for the crust and butter for the filling: label each with its group.
    const name = (i: Ingredient) => i.item.split(',')[0].trim().toLowerCase();
    const repeated = (i: Ingredient) => lines.filter((l) => name(l) === name(i)).length > 1;
    return lines.map((line) => ({ line, group: repeated(line) ? line.group : undefined }));
  });
  private readonly timerBox = viewChild<ElementRef<HTMLElement>>('timerBox');
  private readonly controls = viewChild.required<ElementRef<HTMLElement>>('controls');
  /** Whether the whole big timer is on screen, above the bottom bar. */
  private readonly timerInView = signal(true);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  protected readonly count = computed(() => this.recipe().steps.length);
  protected readonly step = computed(() => this.recipe().steps[this.index()]);
  protected readonly atFirst = computed(() => this.index() === 0);
  protected readonly atLast = computed(() => this.index() === this.count() - 1);

  /** Minutes on each step's timer; undefined for a step with no time. */
  private readonly minutes = computed(() => this.recipe().steps.map(stepTimerMinutes));

  /** The current step's timer, or null when the step has none. */
  protected readonly timer = computed(() => {
    const minutes = this.minutes()[this.index()];
    return minutes ? this.timerView(this.index(), minutes) : null;
  });

  /** The current step's timer for the bottom bar, while the big one is out of sight. */
  protected readonly docked = computed(() => (this.timerInView() ? null : this.timer()));

  /** Timers on other steps that are running or just finished. */
  protected readonly otherTimers = computed(() =>
    Object.entries(this.timers())
      .map(([k, t]) => ({ step: Number(k), state: t }))
      .filter(({ step, state }) => step !== this.index() && state.status !== 'paused')
      .map(({ step }) => this.timerView(step, this.minutes()[step] ?? 0)),
  );

  private interval?: ReturnType<typeof setInterval>;
  private audio?: AudioContext;
  private wakeLock?: WakeLockSentinel;
  private destroyed = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => (this.destroyed = true));
    afterRenderEffect((onCleanup) => this.watchTimer(onCleanup));
    afterNextRender(() => {
      this.restoreTimers();
      void this.requestWakeLock();
      const onVisible = () => {
        // The browser drops the lock when the page is hidden; take it back.
        if (this.document.visibilityState === 'visible') {
          void this.requestWakeLock();
          this.tick();
        }
      };
      this.document.addEventListener('visibilitychange', onVisible);
      destroyRef.onDestroy(() => {
        this.document.removeEventListener('visibilitychange', onVisible);
        void this.wakeLock?.release();
        clearInterval(this.interval);
        void this.audio?.close();
      });
    });
  }

  /** "1 1/2 cups", "2", "pinch", or null for a line with no amount. */
  protected amount(i: Ingredient): string | null {
    return this.lines().get(i)?.amount ?? null;
  }

  protected item(i: Ingredient): string {
    return this.lines().get(i)?.item ?? i.item;
  }

  protected go(i: number): void {
    this.index.set(Math.min(Math.max(i, 0), this.count() - 1));
  }

  protected openIngredients(): void {
    this.sheet().nativeElement.showModal();
  }

  protected closeIngredients(): void {
    this.sheet().nativeElement.close();
  }

  /** A tap on the backdrop lands on the dialog itself, not on its content. */
  protected onSheetClick(event: MouseEvent): void {
    if (event.target === this.sheet().nativeElement) this.closeIngredients();
  }

  protected toggleTimer(): void {
    const step = this.index();
    const minutes = this.minutes()[step];
    if (!minutes) return;
    this.unlockAudio();
    const now = Date.now();
    this.now.set(now);
    if (this.timers()[step]?.status === 'running') {
      this.setTimers(T.pause(this.timers(), step, now));
    } else {
      this.setTimers(T.start(this.timers(), step, minutes * 60_000, now));
    }
    this.syncTicking();
  }

  protected resetTimer(step = this.index()): void {
    this.setTimers(T.reset(this.timers(), step));
    this.syncTicking();
  }

  /**
   * Tapping the step area pages through the steps, like an e-reader: the left third
   * goes back and the rest goes forward, since forward is the common move. Taps on
   * the step's own controls (the ingredients link, the timer) keep their meaning,
   * and the last step never leaves cook mode on a stray tap; Finish does that.
   */
  protected onPageTap(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (target?.closest('button, a, .timer')) return;
    const area = event.currentTarget as HTMLElement;
    const { left, width } = area.getBoundingClientRect();
    if (width > 0 && event.clientX - left < width / 3) this.go(this.index() - 1);
    else this.go(this.index() + 1);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    // Arrow keys scroll the open sheet; they shouldn't change the step behind it.
    if (this.sheet().nativeElement.open) return;
    if (event.key === 'ArrowRight') this.go(this.index() + 1);
    else if (event.key === 'ArrowLeft') this.go(this.index() - 1);
  }

  private timerView(step: number, minutes: number) {
    // Records don't type a missing key as undefined; a never-started step has no entry.
    const state = this.timers()[step] as T.TimerState | undefined;
    const full = minutes * 60_000;
    const length = formatMinutes(minutes);
    const left = T.remainingMs(state, full, this.now());
    const status: T.TimerState['status'] | 'idle' = state?.status ?? 'idle';
    return {
      step,
      name: this.recipe().steps[step].title ?? `Step ${step + 1} timer`,
      status,
      note: { idle: length, running: `of ${length}`, paused: `of ${length}`, done: "Time's up" }[
        status
      ],
      clock: formatClock(left),
      label: { idle: 'Start', running: 'Pause', paused: 'Resume', done: 'Restart' }[status],
    };
  }

  /**
   * Tracks whether the big timer is in view. The line it has to clear is the top of the
   * bar's own controls, not of the docked timer: counting that too would make the docked
   * timer decide its own visibility, and flicker.
   */
  private watchTimer(onCleanup: (fn: () => void) => void): void {
    const box = this.timerBox()?.nativeElement;
    // The "screen stays on" line makes the bar taller, so measure again when it changes.
    this.screenStaysOn();
    if (!box || typeof IntersectionObserver === 'undefined') {
      this.timerInView.set(true);
      return;
    }
    const controls = this.controls().nativeElement;
    const bar = controls.parentElement!.getBoundingClientRect().bottom;
    const covered = Math.ceil(bar - controls.getBoundingClientRect().top);
    const observer = new IntersectionObserver(
      (entries) => this.timerInView.set(entries.at(-1)!.intersectionRatio > 0.95),
      { rootMargin: `0px 0px -${covered}px 0px`, threshold: [0, 0.95, 1] },
    );
    observer.observe(box);
    onCleanup(() => observer.disconnect());
  }

  /** Every change to the timers goes through here, so the saved copy never falls behind. */
  private setTimers(timers: T.Timers): void {
    this.timers.set(timers);
    rememberTimers(this.recipe().slug, timers, Date.now());
  }

  /** In the browser only: the server's page has no timers, and hydration must match it. */
  private restoreTimers(): void {
    const saved = Object.entries(recallTimers(this.recipe().slug, Date.now()));
    // An edited recipe may no longer have a timer on that step.
    const timers = Object.fromEntries(saved.filter(([step]) => this.minutes()[Number(step)]));
    if (!Object.keys(timers).length) return;
    this.timers.set(timers);
    if (T.anyRunning(timers)) this.unlockAudio();
    this.tick();
  }

  /** After a reload the chime stays blocked until a tap, and any tap will do. */
  protected onAnyTap(): void {
    if (!T.anyRunning(this.timers())) return;
    this.unlockAudio();
    if (this.audio?.state === 'suspended') void this.audio.resume();
  }

  private tick(): void {
    const now = Date.now();
    this.now.set(now);
    const { timers, finished } = T.settle(this.timers(), now);
    if (finished.length) {
      this.setTimers(timers);
      this.alert();
    }
    this.syncTicking();
  }

  /** Ticks only while a timer is running, so an idle cook mode does no work. */
  private syncTicking(): void {
    const running = T.anyRunning(this.timers());
    if (running && !this.interval) {
      this.interval = setInterval(() => this.tick(), 250);
    } else if (!running && this.interval) {
      clearInterval(this.interval);
      this.interval = undefined;
    }
  }

  /** Browsers only play Web Audio after a tap, so this runs on the Start tap (and onAnyTap). */
  private unlockAudio(): void {
    if (this.audio || typeof AudioContext === 'undefined') return;
    this.audio = new AudioContext();
  }

  private alert(): void {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    const ctx = this.audio;
    if (!ctx) return;
    void ctx.resume();
    for (let i = 0; i < 3; i++) {
      const at = ctx.currentTime + i * 0.45;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.32);
    }
  }

  private async requestWakeLock(): Promise<void> {
    if (!('wakeLock' in navigator) || this.document.visibilityState !== 'visible') return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      // Granted after the user left cook mode: don't keep the screen on elsewhere.
      if (this.destroyed) {
        void lock.release();
        return;
      }
      this.wakeLock = lock;
      this.screenStaysOn.set(true);
      this.wakeLock.addEventListener('release', () => this.screenStaysOn.set(false));
    } catch {
      // Denied (low battery, or not allowed here). Cook mode works without it.
      this.screenStaysOn.set(false);
    }
  }
}
