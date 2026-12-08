/** Days from `iso` to `now`, rounded down; 0 for the future. */
export function daysAgo(iso: string, now: Date): number {
  const ms = now.getTime() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/**
 * When a meal was last had, in loose words (the design shows no dates): "this week",
 * "last week", "5 weeks ago", "2 months ago". Null (never cooked) is "new".
 */
export function lastHadWords(iso: string | null, now: Date): string {
  if (!iso) return 'new';
  const days = daysAgo(iso, now);
  if (days < 7) return 'this week';
  if (days < 14) return 'last week';
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.max(2, Math.round(days / 30))} months ago`;
  return 'over a year ago';
}

/** History's groups, newest first. */
export const HISTORY_GROUPS = [
  'This week',
  'Last week',
  '2 weeks ago',
  '3 weeks ago',
  'Last month',
  'Earlier',
] as const;

export type HistoryGroup = (typeof HISTORY_GROUPS)[number];

export function historyGroup(iso: string, now: Date): HistoryGroup {
  const days = daysAgo(iso, now);
  if (days < 7) return 'This week';
  if (days < 14) return 'Last week';
  if (days < 21) return '2 weeks ago';
  if (days < 28) return '3 weeks ago';
  if (days < 60) return 'Last month';
  return 'Earlier';
}

/** "Last had 5 weeks ago", "Last had this week", or "New". */
export function lastHadLine(iso: string | null, now: Date): string {
  return iso ? `Last had ${lastHadWords(iso, now)}` : 'New';
}

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
