import type { SourceKind } from '../drafts/draft.model';

/* Labels the import screens show for a draft. */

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
