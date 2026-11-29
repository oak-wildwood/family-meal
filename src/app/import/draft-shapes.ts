/*
 * The draft shapes these screens bind to. They follow the names of the draft model the
 * import flow is adding (src/app/drafts/draft.model.ts, #65), so switching to that file
 * once it lands is an import change, not a rewrite.
 */

/** Where a draft came from. */
export type SourceKind = 'site' | 'claude-card' | 'pasted';

/** The parts of a draft's progress the screens show. */
export interface ProgressCounts {
  /** Everything still to do, counted: "2 to fix" on the drafts list. */
  left: number;
  /** True when Publish can be tapped. */
  canPublish: boolean;
}

/** One row of the drafts list (`/admin`). */
export interface DraftListItem {
  id: string;
  name: string;
  sourceKind: SourceKind;
  sourceUrl: string | null;
  /** When the draft was imported (ISO 8601). */
  createdAt: string;
  progress: ProgressCounts;
}

/** How a draft's origin reads on screen: "example.com", "Recipe card from Claude", "Pasted text". */
export function sourceLabel(kind: SourceKind, url: string | null): string {
  if (kind === 'claude-card') return 'Recipe card from Claude';
  if (kind === 'pasted' || !url) return 'Pasted text';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * When a draft was imported, relative to `now` for the last week: "imported today",
 * "yesterday", "3 days ago", then the date ("Nov 14"). Days are local calendar days.
 */
export function importedWhen(createdAt: string, now: Date): string {
  const then = new Date(createdAt);
  if (Number.isNaN(then.getTime())) return '';
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(then)) / 86_400_000);
  if (days <= 0) return 'imported today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `${MONTHS[then.getMonth()]} ${then.getDate()}`;
}
