import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { GroceryLine, asPlainText, groceryList } from '../kitchen/groceries';
import { KitchenStore } from '../kitchen/kitchen-store';
import { capitalize } from '../kitchen/relative-time';

/**
 * `/admin/groceries` (design: "Groceries, phone" and its offline variant): the shopping list
 * the plan and the pantry make, plus what anyone adds by hand. Big rows to tick in the store;
 * a tick marks the item Have in the pantry. Ticks made with no signal are kept on the phone
 * and sent when it reconnects. Copy puts the list on the clipboard for another app.
 */
@Component({
  selector: 'app-groceries-page',
  imports: [NgTemplateOutlet],
  templateUrl: './groceries-page.html',
  styleUrl: './groceries-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroceriesPage {
  protected readonly store = inject(KitchenStore);

  protected readonly capitalize = capitalize;
  protected readonly ready = this.store.ready;
  protected readonly offline = computed(() => this.store.sync() === 'offline');
  protected readonly list = computed(() => groceryList(this.store.kitchen()));
  protected readonly summary = computed(() => {
    const { toBuy, ticked } = this.list();
    const parts = [`${toBuy} to buy`];
    if (ticked.length) parts.push(`${ticked.length} ticked`);
    parts.push(SYNC_WORDS[this.store.sync()]);
    return parts.join(' · ');
  });
  protected readonly copied = signal<'copied' | 'failed' | null>(null);
  protected readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    void this.store.load();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
  }

  protected toggle(line: GroceryLine): void {
    if (line.ticked) this.store.untick(line);
    else this.store.tick(line);
  }

  protected add(input: HTMLInputElement): void {
    if (!input.value.trim()) return;
    this.store.addGrocery(input.value);
    input.value = '';
    input.focus();
  }

  protected async copy(): Promise<void> {
    const text = asPlainText(this.list());
    try {
      await navigator.clipboard.writeText(text);
      this.flash('copied');
    } catch {
      this.flash('failed');
    }
  }

  protected async share(): Promise<void> {
    try {
      await navigator.share({ title: 'Groceries', text: asPlainText(this.list()) });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  private flash(result: 'copied' | 'failed'): void {
    this.copied.set(result);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(null), 2500);
  }
}

const SYNC_WORDS = {
  synced: 'synced',
  saving: 'saving',
  offline: 'offline',
  failed: 'not saved',
} as const;
