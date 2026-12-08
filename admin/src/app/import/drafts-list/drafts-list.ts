import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Logo } from '@shared/logo/logo';
import type { DraftSummary } from '@shared/drafts/draft.model';
import { importedWhen, sourceLabel } from '../draft-labels';

/**
 * The owner's private drafts (`/admin`): each with where it came from, when, and how much is
 * left, plus the empty state and the undo after a delete (#61, board "Drafts"). Presentation
 * only: the feature work loads, deletes and routes.
 */
@Component({
  selector: 'app-drafts-list',
  imports: [Logo],
  templateUrl: './drafts-list.html',
  styleUrls: ['../import-screen.css', './drafts-list.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftsList {
  readonly drafts = input.required<readonly DraftSummary[]>();
  /** The draft just deleted, while its undo lasts. */
  readonly deleted = input<{ name: string } | null>(null);
  /** "Today", for the relative dates. */
  readonly now = input<Date>(new Date());

  readonly openDraft = output<string>();
  /** The row's ⋯ menu, which holds Delete. */
  readonly draftMenu = output<string>();
  readonly undoDelete = output<void>();
  readonly importRecipe = output<void>();

  protected readonly sourceLabel = sourceLabel;
  protected readonly importedWhen = importedWhen;
}
