import type { DraftSummary } from '@shared/drafts/draft.model';

/**
 * What the import screen (#61) shows, one variant per state on the design board
 * (docs/design/import-refine/artboards/Main.dc.html). The feature work decides the state;
 * this screen only draws it.
 */
export type ImportLinkState =
  /** 1: a link came from the share sheet. `title` is the page title when known. */
  | { kind: 'shared'; url: string; title: string | null }
  /** 2: opened with nothing shared; the owner pastes a link. */
  | { kind: 'empty' }
  /** 3: the server is reading the page. `stage` counts the stages done so far (0 to 3). */
  | { kind: 'importing'; url: string; title: string | null; stage: number }
  /** 4: the page loaded but has no recipe data. */
  | { kind: 'no-recipe'; url: string }
  /** 5: the site refused the request, timed out or errored. `detail` is for the owner. */
  | { kind: 'blocked'; url: string; detail: string | null }
  /** 6: the link is one of this site's own recipe pages. */
  | { kind: 'own-recipe'; recipe: PublishedRef }
  /** 7: this source already has a draft. */
  | { kind: 'draft-exists'; draft: DraftSummary }
  /** 8: this source is already a published recipe. */
  | { kind: 'published-exists'; recipe: PublishedRef };

export interface PublishedRef {
  name: string;
  slug: string;
  /** Date the recipe went public, as YYYY-MM-DD. */
  publishedAt: string;
}

/** The import stages the server reports, in order. */
export const IMPORT_STAGES = [
  'Opened the page',
  'Finding ingredients and steps',
  'Making your private draft',
] as const;

/** "https://www.example.com/a/b?c" -> "example.com". */
export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** "https://www.example.com/a/b?c" -> "example.com/a/b", for showing a link without noise. */
export function displayUrl(url: string): string {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '');
  } catch {
    return url;
  }
}

/** True for an absolute http(s) link, the only kind the server will import. */
export function isHttpUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * How full the import bar is, in percent, with `stage` stages of `total` done. It sits
 * three-quarters through the current stage, so it never rests still at a boundary.
 */
export function importProgress(stage: number, total: number): number {
  const done = Math.min(Math.max(stage, 0), total);
  return Math.round(Math.min(100, ((done + 0.75) / total) * 100));
}

/**
 * A Claude recipe card link. Its page builds the card in the browser, so the server
 * can't read the recipe from the link and the owner pastes the card's text instead.
 */
export function isClaudeLink(url: string): boolean {
  const host = domainOf(url);
  return host === 'claude.ai' || host.endsWith('.claude.ai');
}
