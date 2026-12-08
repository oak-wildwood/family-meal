import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Recipe } from '@shared/recipes/recipe.model';
import { RecipePage } from '@shared/recipes/recipe-page/recipe-page';

/**
 * A draft shown as its public page will look: the real recipe page, under a marker that
 * says it isn't published, with the way back to editing and on to Publish (#61, board
 * "Preview and publish", state 3). The page is inert here, so nothing on it navigates away
 * from the draft.
 */
@Component({
  selector: 'app-draft-preview',
  imports: [RecipePage],
  templateUrl: './draft-preview.html',
  styleUrls: ['../import-screen.css', './draft-preview.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftPreview {
  /** The draft as a recipe, built the same way publishing builds it. */
  readonly recipe = input.required<Recipe>();
  /** False while something must still change; Publish then stays off. */
  readonly canPublish = input(true);
  /** What still has to change, shown above the buttons while Publish is off. */
  readonly blockedReason = input<string | null>(null);

  readonly edit = output<void>();
  readonly publish = output<void>();
}
