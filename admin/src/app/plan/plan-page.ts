import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenStore } from '../kitchen/kitchen-store';
import { MealIndex, history, planSummary, queued } from '../kitchen/plan';
import { lastHadWords } from '../kitchen/relative-time';
import { SyncNote } from '../kitchen/sync-note';
import { AddMealSheet } from './add-meal-sheet';
import { MealQueue } from './meal-queue';

/**
 * `/admin/plan`, the household app's home (design screen 1): the meal queue, with a one-line
 * summary on top and Add a meal within thumb reach. A member sees the queue without the
 * planning controls (design screen 8).
 */
@Component({
  selector: 'app-plan-page',
  imports: [RouterLink, MealQueue, AddMealSheet, SyncNote],
  templateUrl: './plan-page.html',
  styleUrl: './plan-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanPage {
  protected readonly store = inject(KitchenStore);
  private readonly auth = inject(AuthService);

  /** The time "last had" is counted from; fixed in stories. */
  readonly now = input<Date>(new Date());

  protected readonly canPlan = computed(() => this.auth.role() === 'admin');
  protected readonly adding = signal(false);
  protected readonly optionsOpen = signal(false);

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
      when: newest ? lastHadWords(newest, this.now()) : null,
      names: archived.filter((m) => m.archivedAt === newest).map((m) => index.name(m)),
    };
  });

  constructor() {
    void this.store.load();
  }

  protected startNewPlan(): void {
    this.optionsOpen.set(false);
    this.store.startNewPlan();
  }
}
