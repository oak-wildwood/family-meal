import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KitchenStore } from '../kitchen/kitchen-store';
import { PLACE_LABELS, STATE_LABELS } from '../kitchen/kitchen.model';
import { pantryView } from '../kitchen/pantry';

/**
 * The pantry at a glance, for the laptop planning workspace: each place and its items with
 * Have, Low or Out, read only. Changing a state happens on the Pantry tab.
 */
@Component({
  selector: 'app-pantry-glance',
  imports: [RouterLink],
  template: `
    @for (group of view().places; track group.place) {
      <h3 class="place">{{ placeLabels[group.place] }}</h3>
      <ul>
        @for (row of group.rows; track row.item.id) {
          <li>
            <span>{{ row.name }}</span>
            <span class="state" [class.short]="row.item.state !== 'have'">
              {{ stateLabels[row.item.state] }}
            </span>
          </li>
        }
      </ul>
    } @empty {
      <p class="k-muted">Nothing tracked yet.</p>
    }
    <a class="edit" routerLink="/admin/pantry">Edit the pantry</a>
  `,
  styles: `
    :host {
      display: block;
    }
    .place {
      margin: 10px 0 4px;
      font-size: 14px;
      font-weight: 600;
    }
    .place:first-child {
      margin-top: 0;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 3px 0;
      font-size: 15px;
    }
    .state {
      color: var(--muted);
    }
    .state.short {
      color: var(--accent);
      font-weight: 600;
    }
    .edit {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      margin-top: 6px;
      color: var(--accent);
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PantryGlance {
  private readonly store = inject(KitchenStore);
  protected readonly placeLabels = PLACE_LABELS;
  protected readonly stateLabels = STATE_LABELS;
  protected readonly view = computed(() => pantryView(this.store.kitchen()));
}
