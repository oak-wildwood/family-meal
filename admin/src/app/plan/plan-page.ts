import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenStore, MealRef } from '../kitchen/kitchen-store';
import { PantryGlance } from '../pantry/pantry-glance';
import { MealIndex, history, planSummary, queued } from '../kitchen/plan';
import { lastHadWords } from '../kitchen/relative-time';
import { SyncNote } from '../kitchen/sync-note';
import { AddMealSheet } from './add-meal-sheet';
import { HistoryPage } from './history-page';
import { IdeasPage, MEAL_DRAG_TYPE } from './ideas-page';
import { MealQueue } from './meal-queue';

/** Phone: the queue alone. Split (768px+): the queue and one side pane. Wide (1280px+): four columns. */
export type PlanLayout = 'phone' | 'split' | 'wide';
export type SidePane = 'ideas' | 'pantry' | 'history';

/**
 * `/admin/plan`, the household app's home (design screen 1): the meal queue, with a one-line
 * summary on top and Add a meal within thumb reach. A member sees the queue without the
 * planning controls (design screen 8).
 *
 * On a laptop an admin gets the planning workspace (design: "Planning workspace, laptop"):
 * the queue beside Ideas, the pantry at a glance and what was cooked recently, with Ideas
 * dragged onto the queue. At tablet width the queue shares the screen with one of those.
 */
@Component({
  selector: 'app-plan-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MealQueue,
    AddMealSheet,
    SyncNote,
    IdeasPage,
    HistoryPage,
    PantryGlance,
  ],
  templateUrl: './plan-page.html',
  styleUrl: './plan-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanPage {
  protected readonly store = inject(KitchenStore);
  private readonly auth = inject(AuthService);

  /** The time "last had" is counted from; fixed in stories. */
  // The router binds a routed page's unmatched inputs to undefined, so `now` alone cannot be trusted.
  readonly now = input<Date | undefined>(undefined);
  protected readonly clock = computed(() => this.now() ?? new Date());
  /** Fixes the layout instead of following the window width (stories). */
  readonly layout = input<PlanLayout | null>(null);

  protected readonly canPlan = computed(() => this.auth.role() === 'admin');
  protected readonly adding = signal(false);
  protected readonly optionsOpen = signal(false);
  protected readonly pane = signal<SidePane>('ideas');
  protected readonly dropping = signal(false);
  private readonly width = signal<PlanLayout>('phone');
  /** Members plan nothing, so they keep the single column at any width. */
  protected readonly shape = computed<PlanLayout>(() =>
    this.canPlan() ? (this.layout() ?? this.width()) : 'phone',
  );

  private readonly meals = computed(() => this.store.kitchen().meals);
  protected readonly summary = computed(() => planSummary(this.meals()));
  protected readonly open = computed(() => this.meals().filter((m) => !m.archivedAt));
  protected readonly allCooked = computed(
    () => this.open().length > 0 && queued(this.meals()).length === 0,
  );
  /** The last plan's cooked meals, for the empty state ("Cooked last time"). */
  protected readonly lastTime = computed(() => {
    const index = new MealIndex(this.store.kitchen());
    const archived = history(this.meals()).filter((m) => m.archivedAt);
    const newest = archived[0]?.archivedAt;
    return {
      when: newest ? lastHadWords(newest, this.clock()) : null,
      names: archived.filter((m) => m.archivedAt === newest).map((m) => index.name(m)),
    };
  });

  constructor() {
    void this.store.load();
    if (!isPlatformBrowser(inject(PLATFORM_ID)) || typeof matchMedia !== 'function') return;
    const wide = matchMedia('(min-width: 1280px)');
    const split = matchMedia('(min-width: 768px)');
    const update = () => this.width.set(wide.matches ? 'wide' : split.matches ? 'split' : 'phone');
    update();
    wide.addEventListener('change', update);
    split.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => {
      wide.removeEventListener('change', update);
      split.removeEventListener('change', update);
    });
  }

  protected dragOver(event: DragEvent): void {
    if (!this.store.ready() || !event.dataTransfer?.types.includes(MEAL_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    this.dropping.set(true);
  }

  /** A meal dropped from Ideas: before the card it lands on, or at the end. */
  protected drop(event: DragEvent): void {
    this.dropping.set(false);
    const data = event.dataTransfer?.getData(MEAL_DRAG_TYPE);
    if (!data || !this.store.ready()) return;
    event.preventDefault();
    const ref = asMealRef(data);
    if (!ref) return;
    const target = (event.target as Element | null)
      ?.closest('[data-meal-id]')
      ?.getAttribute('data-meal-id');
    const id = this.store.addMeal(ref);
    if (!target) return;
    const ids = queued(this.store.kitchen().meals)
      .map((m) => m.id)
      .filter((m) => m !== id);
    const at = ids.indexOf(target);
    if (at < 0) return;
    ids.splice(at, 0, id);
    this.store.setOrder(ids);
  }

  protected startNewPlan(): void {
    this.optionsOpen.set(false);
    this.store.startNewPlan();
  }
}

/** The dropped data as a meal, or null for anything else (another tab, an old build). */
export function asMealRef(data: string): MealRef | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { recipeId, goToId } = value as { recipeId?: unknown; goToId?: unknown };
  if (typeof recipeId === 'string' && recipeId) return { recipeId };
  if (typeof goToId === 'string' && goToId) return { goToId };
  return null;
}
