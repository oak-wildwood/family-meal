import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { sourceLabel } from '../draft-labels';
import { IMPORT_STAGES, type ImportLinkState, displayUrl, domainOf } from './import-link.model';

/**
 * The import screen: a shared or pasted link on its way to becoming a private draft, and
 * every way that can end short of one (#61, board "Main", states 1 to 8). Presentation only:
 * the feature work owns fetching and routing, and reacts to the outputs.
 */
@Component({
  selector: 'app-import-link',
  imports: [DatePipe, NgTemplateOutlet, RouterLink],
  templateUrl: './import-link.html',
  styleUrls: ['../import-screen.css', './import-link.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportLink {
  readonly state = input.required<ImportLinkState>();
  /** Where "Drafts" goes back to. */
  readonly draftsPath = input('/admin');

  /** Import this link. */
  readonly importLink = output<string>();
  /** Switch to pasting the recipe text (state 9). */
  readonly pasteText = output<void>();
  /** Show the empty link field again, to try another link. */
  readonly changeLink = output<void>();
  readonly retry = output<void>();
  readonly cancel = output<void>();
  readonly openDraft = output<string>();

  protected readonly stages = IMPORT_STAGES;
  protected readonly sourceLabel = sourceLabel;
  protected readonly domainOf = domainOf;
  protected readonly displayUrl = displayUrl;

  /** The link typed or pasted in state 2. */
  protected readonly typed = linkedSignal({ source: this.state, computation: () => '' });
  protected readonly typedIsLink = computed(() => isHttpUrl(this.typed().trim()));

  /** Progress through the stages, as a percentage for the bar. */
  protected readonly progress = computed(() => {
    const s = this.state();
    if (s.kind !== 'importing') return 0;
    // Halfway through the current stage, so the bar never sits still at a boundary.
    const done = Math.min(Math.max(s.stage, 0), this.stages.length);
    return Math.round(Math.min(100, ((done + 0.75) / this.stages.length) * 100));
  });

  protected submitTyped(): void {
    const url = this.typed().trim();
    if (isHttpUrl(url)) this.importLink.emit(url);
  }

  protected async pasteFromClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text) this.typed.set(text.trim());
    } catch {
      // Clipboard access refused or unavailable: the owner can still paste into the field.
    }
  }
}

function isHttpUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
