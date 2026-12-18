import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  afterNextRender,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { formatQuantity } from '@shared/recipes/recipe-json-ld';
import type { DraftIngredient } from '@shared/drafts/draft.model';
import type { ScaleRule } from '@shared/recipes/recipe.model';

type RuleChoice = 'linear' | 'whole' | 'fixed' | 'min';

/** The choices for how a line scales, in the order the sheet shows them. */
const RULES: readonly { value: RuleChoice; label: string }[] = [
  { value: 'linear', label: 'Scales' },
  { value: 'whole', label: 'Whole count' },
  { value: 'fixed', label: 'Stays the same' },
  { value: 'min', label: 'Not below' },
];

/** A standard ingredient name and how many recipes use it. */
export interface PantryName {
  name: string;
  recipes: number;
}

/**
 * Change one ingredient line: its quantity, unit and item, and the standard name it matches
 * for the pantry and shopping list (#61, board "Draft review", state C). Existing names
 * come first; a new one can be made from what's typed.
 */
@Component({
  selector: 'app-ingredient-sheet',
  templateUrl: './ingredient-sheet.html',
  styleUrls: ['../import-screen.css', './ingredient-sheet.css', '../sheet-dialog.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IngredientSheet {
  readonly line = input.required<DraftIngredient>();
  readonly pantryNames = input<readonly PantryName[]>([]);
  /** A line being added, not one already in the draft: no "Remove this line". */
  readonly isNew = input(false);

  readonly save = output<DraftIngredient>();
  readonly dismiss = output<void>();
  /** Drop the line from the draft: it isn't an ingredient. */
  readonly remove = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly qty = linkedSignal(() => {
    const q = this.line().qty;
    return q === undefined ? '' : formatQuantity(q);
  });
  protected readonly unit = linkedSignal(() => this.line().unit ?? '');
  protected readonly item = linkedSignal(() => this.line().item);
  /** What's typed in the pantry name box. */
  protected readonly query = linkedSignal(() => this.line().ingredientName ?? '');
  /** The chosen standard name: an existing one, or a new one to create. */
  protected readonly chosen = linkedSignal(() => this.line().ingredientName);

  /** Existing names matching what's typed, most used first. */
  protected readonly suggestions = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.pantryNames()
      .filter((p) => !q || p.name.includes(q))
      .sort((a, b) => b.recipes - a.recipes)
      .slice(0, 4);
  });
  /**
   * A new name to offer: the item without its prep notes ("flat-leaf parsley"), or what's
   * typed when it starts no existing name. Null when that name already exists.
   */
  protected readonly newName = computed(() => {
    const q = this.query().trim().toLowerCase();
    const fromItem = pantryNameFor(this.item());
    const startsExisting = this.pantryNames().some((p) => p.name.startsWith(q));
    const name = q && !startsExisting ? q : fromItem;
    return !name || this.pantryNames().some((p) => p.name === name) ? null : name;
  });

  /** How the line changes when the recipe is scaled: see ScaleRule. */
  protected readonly rule = linkedSignal<RuleChoice>(() => {
    const s = this.line().scale;
    return typeof s === 'object' ? 'min' : (s ?? 'linear');
  });
  /** The floor for a 'min' rule, as typed. */
  protected readonly min = linkedSignal(() => {
    const s = this.line().scale;
    return typeof s === 'object' ? formatQuantity(s.min) : '';
  });
  protected readonly rules = RULES;
  /** A minimum that isn't a number above 0. */
  protected readonly minInvalid = computed(
    () => this.rule() === 'min' && !((parseQuantity(this.min()) ?? 0) > 0),
  );

  /** Qty holds text that can't be read as a number, so Save would lose it. */
  protected readonly qtyInvalid = computed(
    () => !!this.qty().trim() && parseQuantity(this.qty()) === undefined,
  );

  /** Every option in the list, in order, for the arrow keys. */
  protected readonly options = computed(() => [
    ...this.suggestions().map((s) => s.name),
    ...(this.newName() ? [this.newName()!] : []),
  ]);
  /** The option the arrow keys are on. */
  protected readonly active = linkedSignal(() => this.options().indexOf(this.chosen() ?? ''));

  protected onKey(event: KeyboardEvent): void {
    const n = this.options().length;
    if (!n) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set((this.active() + step + n) % n);
    } else if (event.key === 'Enter' && this.active() >= 0) {
      event.preventDefault();
      this.pick(this.options()[this.active()]);
    }
  }

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      if (!dialog.open) dialog.showModal();
    });
  }

  /** Typing a different name drops the old choice, so Save waits for one that matches the box. */
  protected onQuery(value: string): void {
    this.query.set(value);
    if (value.trim().toLowerCase() !== this.chosen()) this.chosen.set(null);
  }

  protected pick(name: string): void {
    this.chosen.set(name);
    this.query.set(name);
  }

  protected submit(): void {
    const name = this.chosen();
    if (!name || !this.item().trim() || this.qtyInvalid() || this.minInvalid()) return;
    const qty = parseQuantity(this.qty());
    const rule = this.rule();
    const scale: ScaleRule | undefined =
      rule === 'linear' ? undefined : rule === 'min' ? { min: parseQuantity(this.min())! } : rule;
    const { scale: _old, ...line } = this.line();
    this.save.emit({
      ...line,
      ...(scale && { scale }),
      qty,
      unit: this.unit().trim() || undefined,
      item: this.item().trim(),
      ingredientName: name,
      confirmed: true,
    });
  }
}

/** A new standard name from an item: the item without its prep notes, lowercased. */
export function pantryNameFor(item: string): string {
  return item.split(',')[0].trim().toLowerCase();
}

/** "1 1/2" -> 1.5, "1/2" -> 0.5, "2" -> 2; empty or unreadable -> undefined. */
export function parseQuantity(text: string): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  const parts = t.split(/\s+/);
  let total = 0;
  for (const part of parts) {
    const frac = part.match(/^(\d+)\/(\d+)$/);
    const n = frac ? Number(frac[1]) / Number(frac[2]) : Number(part);
    if (!Number.isFinite(n)) return undefined;
    total += n;
  }
  return total;
}
