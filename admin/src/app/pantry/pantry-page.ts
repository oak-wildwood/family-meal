import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { KitchenStore } from '../kitchen/kitchen-store';
import {
  PANTRY_PLACES,
  PLACE_LABELS,
  PantryPlace,
  PantryState,
  STATE_LABELS,
} from '../kitchen/kitchen.model';
import {
  PantryFilter,
  PantryRow,
  STARTER_STAPLES,
  pantrySuggestions,
  pantrySummary,
  pantryView,
} from '../kitchen/pantry';
import { placeFor } from '../kitchen/sections';
import { SyncNote } from '../kitchen/sync-note';

/**
 * `/admin/pantry` (design: "Pantry, phone"): what the household keeps, by place, each with
 * Have, Low or Out and nothing finer. Low and Out put the item on the grocery list. An empty
 * pantry starts from a handful of staples.
 */
@Component({
  selector: 'app-pantry-page',
  imports: [SyncNote],
  templateUrl: './pantry-page.html',
  styleUrl: './pantry-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PantryPage {
  private readonly store = inject(KitchenStore);
  private readonly sheet = viewChild<ElementRef<HTMLDialogElement>>('sheet');

  /** Inside the laptop workspace: a short heading and no add form. */
  readonly embedded = input(false);

  protected readonly places = PANTRY_PLACES;
  protected readonly placeLabels = PLACE_LABELS;
  protected readonly states: PantryState[] = ['have', 'low', 'out'];
  protected readonly stateLabels = STATE_LABELS;
  protected readonly staples = STARTER_STAPLES;

  protected readonly ready = this.store.ready;
  protected readonly query = signal('');
  protected readonly filter = signal<PantryFilter>('all');
  protected readonly collapsed = signal<PantryPlace[]>([]);
  protected readonly adding = signal(false);
  protected readonly newName = signal('');
  /** The place picked for a new item; null means "guess from the name". */
  protected readonly newPlace = signal<PantryPlace | null>(null);
  protected readonly picked = signal<string[]>([]);
  /** The item whose sheet (move, remove) is open. */
  protected readonly menuFor = signal<string | null>(null);

  protected readonly view = computed(() =>
    pantryView(this.store.kitchen(), this.query(), this.filter()),
  );
  protected readonly summary = computed(() => pantrySummary(this.view()));
  protected readonly empty = computed(() => this.view().total === 0);
  protected readonly suggestions = computed(() =>
    pantrySuggestions(this.store.kitchen(), this.newName()),
  );
  protected readonly placeShown = computed(
    () => this.newPlace() ?? (this.newName().trim() ? placeFor(this.newName()) : 'pantry'),
  );
  protected readonly menuRow = computed<PantryRow | null>(
    () =>
      this.view()
        .places.flatMap((p) => p.rows)
        .find((r) => r.item.id === this.menuFor()) ?? null,
  );

  constructor() {
    void this.store.load();
    effect(() => {
      const dialog = this.sheet()?.nativeElement;
      if (!dialog) return;
      const want = !!this.menuRow();
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
  }

  protected setFilter(filter: PantryFilter): void {
    this.filter.set(this.filter() === filter ? 'all' : filter);
  }

  protected toggle(place: PantryPlace): void {
    this.collapsed.update((c) =>
      c.includes(place) ? c.filter((p) => p !== place) : [...c, place],
    );
  }

  protected setState(row: PantryRow, state: PantryState): void {
    if (row.item.state !== state) this.store.setPantryState(row.item.id, state);
  }

  protected openAdd(): void {
    this.adding.set(true);
    this.newName.set('');
    this.newPlace.set(null);
  }

  protected add(name = this.newName()): void {
    if (!name.trim()) return;
    this.store.addToPantry(name, this.newPlace() ?? undefined);
    this.newName.set('');
    this.newPlace.set(null);
  }

  protected togglePick(name: string): void {
    this.picked.update((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  }

  protected addPicked(): void {
    for (const name of this.picked()) this.store.addToPantry(name);
    this.picked.set([]);
  }

  protected move(row: PantryRow, place: PantryPlace): void {
    if (row.item.place !== place) this.store.setPantryPlace(row.item.id, place);
    this.menuFor.set(null);
  }

  protected remove(row: PantryRow): void {
    this.store.removeFromPantry(row.item.id);
    this.menuFor.set(null);
  }
}
