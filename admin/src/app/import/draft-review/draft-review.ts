import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { normalizeText } from '@shared/drafts/draft-progress';
import { splitStepTitle } from '@shared/drafts/step-title';
import { tagLabel } from '@shared/recipes/display';
import { formatQuantity } from '@shared/recipes/recipe-json-ld';
import type { Vessel } from '@shared/recipes/recipe.model';
import { POT_SIZES } from '@shared/recipes/scaling/vessels';
import type {
  DetailField,
  Draft,
  DraftContent,
  DraftIngredient,
  DraftProgress,
  DraftStep,
  DraftTarget,
} from '@shared/drafts/draft.model';
import { IngredientSheet, type PantryName, pantryNameFor } from './ingredient-sheet';
import { count, SummaryLine, summaryLines } from './summary-text';

/** The parts of the draft a story or a deep link can open at. */
export type DraftSection = 'top' | 'ingredients' | 'steps' | 'details';

/** Ingredient lines with the group heading they sit under, in order. */
interface IngredientGroupView {
  name: string | null;
  lines: { line: DraftIngredient; index: number }[];
}

/**
 * Draft review, the heart of the import (#61, board "Draft review"): the owner confirms the
 * ingredient guesses and fills the gaps, and may rewrite the copied description and steps,
 * with a summary of what's left on top and Publish held back until the ingredients are
 * confirmed and the required details are in.
 *
 * Controlled: every edit goes out through `contentChange`, and the feature work saves it and
 * passes the draft and its progress (draftProgress) back in.
 */
@Component({
  selector: 'app-draft-review',
  imports: [NgTemplateOutlet, RouterLink, IngredientSheet],
  templateUrl: './draft-review.html',
  styleUrls: ['../import-screen.css', './draft-review.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftReview {
  readonly draft = input.required<Draft>();
  readonly progress = input.required<DraftProgress>();
  /** Whether the last edit is saved yet. */
  readonly saving = input(false);
  /** Where to open: the top, or a section the summary or a link points at. */
  readonly section = input<DraftSection>('top');
  /** The ingredient line open in the edit sheet, if any. */
  readonly editing = input<number | null>(null);
  /** Standard names to suggest when changing a match. */
  readonly pantryNames = input<readonly PantryName[]>([]);
  /** Categories to pick from. */
  readonly categories = input<readonly string[]>(['Mains', 'Salads', 'Sides', 'Soups']);
  /** The site's existing tags, offered first. */
  readonly knownTags = input<readonly string[]>([]);
  readonly draftsPath = input('/admin/recipes');
  /** Where the draft's photo can be seen, once it has one. */
  readonly photoUrl = input<string | null>(null);
  /** While a chosen photo is uploading. */
  readonly photoBusy = input(false);

  readonly contentChange = output<DraftContent>();
  readonly preview = output<void>();
  readonly publish = output<void>();
  readonly addTag = output<void>();
  readonly addPhoto = output<void>();
  readonly removePhoto = output<void>();
  readonly renameGroup = output<string>();

  private readonly doc = inject(DOCUMENT);

  protected readonly content = computed(() => this.draft().content);
  protected readonly lines = computed(() => summaryLines(this.progress()));
  protected readonly ready = computed(
    () =>
      this.progress().canPublish &&
      this.progress().left === 0 &&
      this.progress().copied.length === 0 &&
      this.progress().mismatched.length === 0,
  );
  protected readonly editingLine = linkedSignal(() => this.editing());
  /** Which draft this is: a computed, so a saved edit of the same draft doesn't count as a new one. */
  private readonly draftId = computed(() => this.draft().id);
  /** The line last removed and where it was, so a mis-tap can be undone. Cleared on another draft. */
  protected readonly removed = linkedSignal<
    string,
    { line: DraftIngredient; index: number } | null
  >({ source: this.draftId, computation: () => null });
  protected readonly creditHost = computed(() => {
    const credit = this.draft().basedOn;
    if (!credit) return null;
    try {
      return new URL(credit).hostname.replace(/^www\./, '');
    } catch {
      return credit;
    }
  });

  /** Imported photos are stored under `imports/` (src/server/import/photo.ts). */
  protected readonly photoHint = computed(() => {
    const path = this.content().imagePath;
    if (!path) return 'Optional. Fine to leave empty.';
    if (!path.startsWith('imports/')) return 'Your photo.';
    const host = this.creditHost();
    return host ? `From ${host}. Swap in your own when you can.` : 'From the recipe’s page.';
  });

  protected readonly groups = computed<IngredientGroupView[]>(() => {
    const groups: IngredientGroupView[] = [];
    this.content().ingredients.forEach((line, index) => {
      const name = line.group?.trim() || null;
      const last = groups.at(-1);
      if (last && last.name === name) last.lines.push({ line, index });
      else groups.push({ name, lines: [{ line, index }] });
    });
    return groups;
  });

  protected readonly stepsToRewrite = computed(
    () => this.progress().copied.filter((t) => t.kind === 'step').length,
  );
  protected readonly emptySteps = computed(
    () => this.progress().empty.filter((t) => t.kind === 'step').length,
  );
  protected readonly guessCount = computed(() => this.progress().toConfirm.length);
  protected readonly descriptionCopied = computed(() =>
    [...this.progress().copied, ...this.progress().empty].some((t) => t.kind === 'description'),
  );
  /** An empty description is shown like a copied one, but the screen asks for words instead. */
  protected readonly descriptionEmpty = computed(() => !this.content().description.trim());
  protected readonly mayVouch = computed(() => this.draft().sourceKind === 'claude-card');

  protected readonly count = count;
  protected readonly tagLabel = tagLabel;
  protected readonly formatQuantity = formatQuantity;
  protected readonly times = [
    { field: 'prepMinutes', label: 'Prep' },
    { field: 'cookMinutes', label: 'Cook' },
    { field: 'totalMinutes', label: 'Total' },
  ] as const;

  /** "Cook time missing", "2 times missing" for the Times heading. */
  protected readonly timesGapLabel = computed(() => {
    const missing = this.times.filter((t) => this.isGap(t.field));
    if (!missing.length) return null;
    return missing.length === 1
      ? `${missing[0].label} time missing`
      : `${missing.length} times missing`;
  });
  /** "2 cans kidney beans", for the row's label. */
  protected readonly qtyAndItem = (line: DraftIngredient) =>
    [this.qty(line), line.item].filter(Boolean).join(' ');
  /**
   * The blank line the sheet opens with for Add ingredient. It goes under the last line's
   * heading, and joins the draft only when it's saved, so a cancelled add leaves nothing behind.
   */
  protected readonly newLine = computed<DraftIngredient>(() => {
    const group = this.content().ingredients.at(-1)?.group;
    return {
      item: '',
      original: '',
      ingredientName: null,
      confirmed: false,
      ...(group ? { group } : {}),
    };
  });
  protected readonly qty = (line: DraftIngredient) =>
    [line.qty === undefined ? null : formatQuantity(line.qty), line.unit].filter(Boolean).join(' ');

  constructor() {
    afterNextRender(() => {
      const section = this.section();
      if (section !== 'top') this.doc.getElementById(`draft-${section}`)?.scrollIntoView();
    });
  }

  /** Copied or empty: either way the step isn't in the owner's words yet. */
  protected isStepCopied(index: number): boolean {
    const p = this.progress();
    return [...p.copied, ...p.empty].some((t) => t.kind === 'step' && t.index === index);
  }

  protected isGuess(index: number): boolean {
    return this.progress().toConfirm.some((t) => t.kind === 'ingredient' && t.index === index);
  }

  protected isGap(field: DetailField): boolean {
    return this.progress().gaps.some((g) => g.field === field);
  }

  /** Same text as the source, compared the way draftProgress compares it. */
  protected sameAsOriginal(step: DraftStep, original: string | null | undefined): boolean {
    if (!original) return false;
    const versions = [step.text, ...(step.title ? [`${step.title}: ${step.text}`] : [])];
    return versions.some((v) => normalizeText(v) === normalizeText(original));
  }

  /** A new standard name for a line with no match: the item without its prep notes. */
  protected suggestedName(line: DraftIngredient): string {
    return pantryNameFor(line.item);
  }

  /** Amounts in step `i` that ask for more than the list has. */
  protected mismatchesOf(i: number) {
    return this.progress().mismatched.filter((m) => m.index === i);
  }

  /** Scrolls to what a summary line is about and puts the cursor there. */

  protected jumpTo(kind: SummaryLine['kind']): void {
    const p = this.progress();
    const target: DraftTarget | undefined =
      kind === 'empty'
        ? p.empty[0]
        : kind === 'rewrite'
          ? p.copied[0]
          : kind === 'guess'
            ? p.toConfirm[0]
            : kind === 'amount'
              ? p.mismatched[0] && { kind: 'step', index: p.mismatched[0].index }
              : p.gaps[0] && { kind: 'detail', field: p.gaps[0].field };
    if (!target) return;
    const id =
      target.kind === 'description'
        ? 'draft-description-text'
        : target.kind === 'step'
          ? `draft-step-${target.index}`
          : target.kind === 'ingredient'
            ? `draft-ing-${target.index}`
            : `draft-${target.field}`;
    const el = this.doc.getElementById(id);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }

  // ---- Edits: each emits the whole new content. ----

  protected update(patch: Partial<DraftContent>): void {
    this.contentChange.emit({ ...this.content(), ...patch });
  }

  protected updateStep(index: number, patch: Partial<DraftStep>): void {
    this.update({
      steps: this.content().steps.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  }

  /**
   * When the owner leaves a step whose title is empty and whose text leads with one
   * ("Make the sauce: Whisk…"), the lead-in moves into the title, as it does on import.
   */
  protected titleFromLeadIn(index: number, text: string): void {
    const step = this.content().steps[index];
    if (!step || step.title?.trim()) return;
    const split = splitStepTitle(text);
    if (split.title) this.updateStep(index, { title: split.title, text: split.text });
  }

  protected updateIngredient(index: number, line: DraftIngredient): void {
    const ingredients = this.content().ingredients;
    this.update({
      ingredients:
        index >= ingredients.length
          ? [...ingredients, line]
          : ingredients.map((l, i) => (i === index ? line : l)),
    });
  }

  /** The line the sheet edits: one in the draft, or the blank one an add starts from. */
  protected sheetLine(index: number): DraftIngredient {
    return this.content().ingredients.at(index) ?? this.newLine();
  }

  /** Opens the sheet on a blank line past the end; Save adds it. */
  protected addLine(): void {
    this.editingLine.set(this.content().ingredients.length);
  }

  protected confirm(index: number): void {
    const line = this.content().ingredients[index];
    this.updateIngredient(index, {
      ...line,
      ingredientName: line.ingredientName ?? this.suggestedName(line),
      confirmed: true,
    });
  }

  protected saveLine(index: number, line: DraftIngredient): void {
    this.updateIngredient(index, { ...line, confirmed: true });
    this.editingLine.set(null);
  }

  /**
   * Drops a line that isn't an ingredient at all ("Deselect All" scraped from the source
   * page), so it no longer waits to be confirmed or reaches the recipe.
   */
  protected removeLine(index: number): void {
    const ingredients = this.content().ingredients;
    const line = ingredients[index];
    this.editingLine.set(null);
    if (!line) return;
    this.removed.set({ line, index });
    this.update({ ingredients: ingredients.filter((_, i) => i !== index) });
  }

  protected undoRemove(): void {
    const r = this.removed();
    if (!r) return;
    const ingredients = [...this.content().ingredients];
    ingredients.splice(Math.min(r.index, ingredients.length), 0, r.line);
    this.removed.set(null);
    this.update({ ingredients });
  }

  protected setMinutes(field: 'prepMinutes' | 'cookMinutes' | 'totalMinutes', raw: string): void {
    const n = Number.parseInt(raw, 10);
    this.update({ [field]: Number.isFinite(n) && n >= 0 ? n : null });
  }

  protected stepServings(by: number): void {
    const next = Math.max(1, (this.content().servings ?? 0) + by);
    this.update({ servings: next });
  }

  protected toggleCategory(category: string): void {
    this.update({ category: this.content().category === category ? null : category });
  }

  protected readonly potSizes = POT_SIZES;

  /** Picks what the recipe is made in; picking the current one again clears it. */
  protected toggleVessel(kind: Vessel['kind']): void {
    if (this.content().vessel?.kind === kind) return this.update({ vessel: null });
    // 6 quarts is the common pressure cooker; the size is one tap to change.
    this.update({ vessel: kind === 'pan' ? { kind, size: '' } : { kind, quarts: 6 } });
  }

  protected setPanSize(size: string): void {
    this.update({ vessel: { kind: 'pan', size } });
  }

  protected setPotSize(quarts: number): void {
    this.update({ vessel: { kind: 'pressure-cooker', quarts } });
  }

  protected toggleTag(tag: string): void {
    const tags = this.content().tags;
    this.update({ tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] });
  }

  /** Known tags first, then any of the draft's own that aren't known yet. */
  protected readonly tagOptions = computed(() => {
    const known = this.knownTags();
    return [...known, ...this.content().tags.filter((t) => !known.includes(t))];
  });
}
