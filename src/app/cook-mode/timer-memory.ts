/**
 * Keeps a recipe's timers in this browser, so leaving cook mode, reloading, or Android
 * closing the app doesn't lose them. A running timer stores when it ends, so it is still
 * right however long the page was gone.
 */
import { TimerState, Timers } from './cook-timers';

const PREFIX = 'family-meal.cook-timers.v1.';

/** Past this, a paused or finished timer belongs to an earlier meal. */
const STALE_MS = 12 * 60 * 60_000;

/**
 * The timers saved for a recipe. One that ended while the page was gone comes back still
 * marked running, so the next `settle` reports it as just finished.
 */
export function recallTimers(slug: string, now: number): Timers {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PREFIX + slug) ?? 'null');
    if (!isRecord(saved) || typeof saved['savedAt'] !== 'number' || !isRecord(saved['timers']))
      return {};
    const pausedTooLong = now - saved['savedAt'] > STALE_MS;
    const timers: Record<number, TimerState> = {};
    for (const [step, t] of Object.entries(saved['timers'])) {
      if (!isRecord(t)) continue;
      const { status, endsAt, remainingMs } = t;
      if (status === 'running' && typeof endsAt === 'number' && now - endsAt <= STALE_MS)
        timers[Number(step)] = { status, endsAt };
      else if (status === 'paused' && typeof remainingMs === 'number' && !pausedTooLong)
        timers[Number(step)] = { status, remainingMs };
    }
    return timers;
  } catch {
    // Storage blocked, or not ours to read: start with no timers.
    return {};
  }
}

/** Saves the timers still to come; a finished one has already been announced. */
export function rememberTimers(slug: string, timers: Timers, now: number): void {
  try {
    const open = Object.entries(timers).filter(([, t]) => t.status !== 'done');
    if (open.length)
      localStorage.setItem(
        PREFIX + slug,
        JSON.stringify({ savedAt: now, timers: Object.fromEntries(open) }),
      );
    else localStorage.removeItem(PREFIX + slug);
  } catch {
    // Storage blocked or full: the timers still run on this page.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
