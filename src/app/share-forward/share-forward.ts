import { ChangeDetectionStrategy, Component, afterNextRender, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** Where the admin app takes a share (its manifest's `share_target`). */
export const ADMIN_SHARE_PATH = '/admin/share';

/**
 * The share target moved to the admin app (ADR 0008), but a phone that installed the site
 * before the split still opens `/share?url=…` from its share sheet. This forwards the share,
 * query and all, with a full page load.
 *
 * It forwards in the browser, not with a server redirect: an installed site worker from
 * before the split answers every `/share` navigation with one cached, query-less copy, and a
 * worker can't answer a navigation with a redirect. So the query is read from the address bar.
 */
@Component({
  selector: 'app-share-forward',
  template: `<main class="page">
    <h1 class="h">Import a recipe</h1>
    <p class="muted">
      Opening the household app… If nothing happens,
      <a href="/admin/import">open the import screen</a>.
    </p>
  </main>`,
  styles: `
    :host {
      display: block;
      padding-top: max(16px, env(safe-area-inset-top));
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareForward {
  constructor() {
    const document = inject(DOCUMENT);
    afterNextRender(() => {
      document.location.replace(forwardUrl(document.location.search));
    });
  }
}

/** The admin app's share page with the same query (`?url=…&title=…&text=…`). */
export function forwardUrl(search: string): string {
  return ADMIN_SHARE_PATH + (search.startsWith('?') && search.length > 1 ? search : '');
}
