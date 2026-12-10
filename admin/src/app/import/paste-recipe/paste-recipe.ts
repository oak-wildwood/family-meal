import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';

export interface PastedRecipe {
  text: string;
  /** Where the recipe came from, for the "Based on" credit. Empty when unknown. */
  source: string;
}

/**
 * The fallback when a link can't be imported: the owner pastes the recipe text and the server
 * sorts it into a draft (#61, board "Main", state 9). Presentation only.
 */
@Component({
  selector: 'app-paste-recipe',
  templateUrl: './paste-recipe.html',
  styleUrls: ['../import-screen.css', '../wide-screen.css', './paste-recipe.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasteRecipe {
  /** Text to start from, such as what the share sheet carried. */
  readonly text = input('');
  /** The page the text came from, when there was one. */
  readonly source = input('');

  readonly makeDraft = output<PastedRecipe>();
  readonly back = output<void>();

  protected readonly typedText = linkedSignal(() => this.text());
  protected readonly typedSource = linkedSignal(() => this.source());
  protected readonly canSubmit = computed(() => this.typedText().trim().length > 0);

  protected submit(): void {
    if (!this.canSubmit()) return;
    this.makeDraft.emit({ text: this.typedText().trim(), source: this.typedSource().trim() });
  }
}
