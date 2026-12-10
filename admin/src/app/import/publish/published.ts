import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_ORIGIN } from '@shared/site-origin';

/**
 * After publishing: the recipe is live, with its link to open or copy (#61, board "Preview
 * and publish", state 4c). Presentation only.
 */
@Component({
  selector: 'app-published',
  imports: [RouterLink],
  templateUrl: './published.html',
  styleUrls: ['../import-screen.css', '../wide-screen.css', './published.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Published {
  readonly name = input.required<string>();
  readonly slug = input.required<string>();
  /** Where "Back to drafts" goes. */
  readonly draftsPath = input('/admin/recipes');

  /** The link was copied (or copying failed and the owner has to copy it by hand). */
  readonly copied = output<boolean>();

  private readonly origin = inject(SITE_ORIGIN);
  protected readonly host = this.origin.replace(/^https?:\/\//, '');
  protected readonly didCopy = signal(false);

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${this.origin}/recipes/${this.slug()}`);
      this.didCopy.set(true);
      this.copied.emit(true);
    } catch {
      this.copied.emit(false);
    }
  }
}
