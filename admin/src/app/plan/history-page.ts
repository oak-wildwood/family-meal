import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { PLACEHOLDER_NAME } from '../kitchen/placeholder-name';
import { KitchenStore } from '../kitchen/kitchen-store';
import { PlanMeal } from '../kitchen/kitchen.model';
import { MealIndex, history } from '../kitchen/plan';
import { HISTORY_GROUPS, historyGroup } from '../kitchen/relative-time';

/**
 * `/admin/plan/history` (design screen 5): what was cooked, newest first, in relative groups
 * ("This week", "Last week", "Last month") with no dates. Plan again puts a meal back on the
 * plan. Each recipe's "last had" hint comes from here.
 */
@Component({
  selector: 'app-history-page',
  imports: [RouterLink],
  templateUrl: './history-page.html',
  styleUrl: './history-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryPage {
  private readonly store = inject(KitchenStore);
  private readonly auth = inject(AuthService);

  // The router binds a routed page's unmatched inputs to undefined, so `now` alone cannot be trusted.
  readonly now = input<Date | undefined>(undefined);
  protected readonly clock = computed(() => this.now() ?? new Date());
  /** Inside the laptop workspace: a short list, no back link or page title. */
  readonly embedded = input(false);

  protected readonly canPlan = computed(() => this.auth.role() === 'admin');
  protected readonly ready = this.store.ready;
  protected readonly placeholderName = PLACEHOLDER_NAME;
  /** Meals put back on the plan from here. */
  protected readonly again = signal<string[]>([]);

  protected readonly groups = computed(() => {
    const index = new MealIndex(this.store.kitchen());
    const cooked = history(this.store.kitchen().meals);
    const limit = this.embedded() ? 3 : HISTORY_GROUPS.length;
    return HISTORY_GROUPS.slice(0, limit)
      .map((group) => ({
        group,
        rows: cooked
          .filter((m) => historyGroup(m.cookedAt!, this.clock()) === group)
          .map((m) => ({ meal: m, name: index.name(m), goTo: !!m.goToId })),
      }))
      .filter((g) => g.rows.length);
  });

  constructor() {
    void this.store.load();
  }

  protected planAgain(meal: PlanMeal): void {
    this.store.addMeal(meal.recipeId ? { recipeId: meal.recipeId } : { goToId: meal.goToId! });
    this.again.update((ids) => [...ids, meal.id]);
  }
}
