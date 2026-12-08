import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { SITE_ORIGIN } from '@shared/site-origin';
import { ownRecipePath, readShare } from '@shared/share/shared-link';

/**
 * Where the Android share sheet lands (`share_target` in the web manifest). It hands the
 * share to the import screen (`/admin/import`, #68), or opens the recipe when the link is
 * one of this site's own. The server renders it without the share, and the service worker
 * answers every /share?… with one cached copy, so it reads the query only after the first
 * render, which keeps hydration matching.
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

  /** True when the share held nothing to import. */
  protected readonly empty = signal(false);

  constructor() {
    afterNextRender(() => {
      const shared = readShare({ url: this.url(), title: this.title(), text: this.text() });
      const origins = [this.siteOrigin, this.document.location.origin];
      const own = shared.url ? ownRecipePath(shared.url, origins) : null;
      if (own) {
        void this.router.navigateByUrl(own, { replaceUrl: true });
        return;
      }
      const text = this.text()?.trim();
      if (!shared.url && !text) {
        this.empty.set(true);
        return;
      }
      // A link goes to the import screen; text with no link opens the paste screen there.
      const queryParams = shared.url
        ? { url: shared.url, ...(shared.title && { title: shared.title }) }
        : { text };
      void this.router.navigate(['/admin/import'], { queryParams, replaceUrl: true });
    });
  }
}
