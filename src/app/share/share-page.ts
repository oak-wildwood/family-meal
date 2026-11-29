import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { SITE_ORIGIN } from '../site-origin';
import { ownRecipePath, readShare } from './shared-link';

/**
 * Where the Android share sheet lands (`share_target` in the web manifest). The
 * server renders it without the share, and the service worker answers every
 * /share?… with one cached copy, so it shows nothing until it runs in the
 * browser; reading the query only after the first render keeps hydration matching.
 */
@Component({
  selector: 'app-share-page',
  imports: [RouterLink],
  templateUrl: './share-page.html',
  styleUrl: './share-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharePage {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly siteOrigin = inject(SITE_ORIGIN);

  /** Query params from the share sheet, bound by withComponentInputBinding. */
  readonly url = input<string>();
  readonly title = input<string>();
  readonly text = input<string>();

  protected readonly ready = signal(false);
  protected readonly copied = signal(false);

  protected readonly shared = computed(() =>
    readShare({ url: this.url(), title: this.title(), text: this.text() }),
  );

  /** Hands the link to Claude, where the add-recipe skill turns it into a recipe. */
  protected readonly claudeHref = computed(() => {
    const url = this.shared().url;
    return url
      ? `https://claude.ai/new?q=${encodeURIComponent(`Add this recipe to Family Meal: ${url}`)}`
      : null;
  });

  constructor() {
    afterNextRender(() => {
      const url = this.shared().url;
      const origins = [this.siteOrigin, this.document.location.origin];
      const own = url ? ownRecipePath(url, origins) : null;
      if (own) {
        void this.router.navigateByUrl(own, { replaceUrl: true });
        return;
      }
      this.ready.set(true);
    });
  }

  protected async copy(): Promise<void> {
    const url = this.shared().url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
    } catch {
      // Clipboard refused (no permission or no secure context); the link is on screen to copy by hand.
    }
  }
}
