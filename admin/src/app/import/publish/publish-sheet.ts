import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { SITE_ORIGIN } from '@shared/site-origin';

/** The slug is already used by another recipe, with a free variant to offer. */
export interface SlugTaken {
  /** The recipe that has it: "Lemony Lentil Salad". */
  by: string;
  suggestion: string;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Why a slug can't be published yet, or null when it can. */
export function slugProblem(slug: string, taken: SlugTaken | null): string | null {
  if (!slug) return 'Give the recipe a link.';
  if (!SLUG.test(slug)) return 'Use lowercase letters, numbers and single dashes.';
  if (taken) return "Pick a link that isn't taken.";
  return null;
}

/**
 * The last step before a draft goes public: the recipe's link, editable here for the last
 * time, and plainly what publishing means (#61, board "Preview and publish", states 4 and
 * 4b). A modal sheet over the draft. The feature work checks the slug as it changes and
 * answers through `taken`.
 */
@Component({
  selector: 'app-publish-sheet',
  templateUrl: './publish-sheet.html',
  styleUrls: ['../import-screen.css', './publish-sheet.css', '../sheet-dialog.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublishSheet {
  /** The slug to start from, usually made from the recipe name. */
  readonly slug = input.required<string>();
  /** Set while the typed slug belongs to another recipe. */
  readonly taken = input<SlugTaken | null>(null);

  /** The typed slug, as it changes, so availability can be checked. */
  readonly slugChange = output<string>();
  readonly publish = output<string>();
  readonly dismiss = output<void>();

  private readonly origin = inject(SITE_ORIGIN);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly typed = linkedSignal(() => this.slug());
  protected readonly host = this.origin.replace(/^https?:\/\//, '');
  protected readonly valid = computed(() => SLUG.test(this.typed()));
  protected readonly blockedReason = computed(() => slugProblem(this.typed(), this.taken()));

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      if (!dialog.open) dialog.showModal();
    });
  }

  protected onInput(value: string): void {
    this.typed.set(value.trim().toLowerCase());
    this.slugChange.emit(this.typed());
  }

  protected useSuggestion(slug: string): void {
    this.typed.set(slug);
    this.slugChange.emit(slug);
  }

  /** Whether the current press started on the scrim; a drag out of the sheet doesn't count. */
  protected pressedOnScrim = false;

  /**
   * A tap on the scrim closes the sheet. Clicks on the backdrop land on the dialog itself, so
   * one there outside the sheet's box is on the scrim. Handled here rather than with
   * `closedby`, which older iOS Safari lacks.
   */
  protected onScrim(event: MouseEvent): boolean {
    const dialog = this.dialog().nativeElement;
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    );
  }

  protected onSheetClick(event: MouseEvent): void {
    const scrim = this.pressedOnScrim && this.onScrim(event);
    this.pressedOnScrim = false;
    if (scrim) this.dismiss.emit();
  }

  protected submit(): void {
    if (!this.blockedReason()) this.publish.emit(this.typed());
  }
}
