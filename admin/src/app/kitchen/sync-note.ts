import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KitchenStore } from './kitchen-store';

/**
 * A quiet line saying whether changes reached the database: nothing when they did (or are
 * on their way), "Offline · changes save on this phone", or a save that failed.
 */
@Component({
  selector: 'app-sync-note',
  template: `
    @switch (store.sync()) {
      @case ('offline') {
        <p class="note" role="status">
          Offline ·
          {{ store.pending() ? 'changes save on this phone' : 'showing what this phone saved' }}
        </p>
      }
      @case ('failed') {
        <p class="note failed" role="alert">
          A change didn’t save, so the list was reloaded.
          <button type="button" class="link" (click)="store.clearFailure()">OK</button>
        </p>
      }
    }
  `,
  styles: `
    .note {
      margin: 6px 0 0;
      font-size: 14px;
      color: var(--muted);
    }
    .failed {
      color: var(--text);
    }
    .link {
      min-height: 44px;
      padding: 0 8px;
      border: 0;
      background: none;
      color: var(--accent);
      font-weight: 600;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SyncNote {
  protected readonly store = inject(KitchenStore);
}
