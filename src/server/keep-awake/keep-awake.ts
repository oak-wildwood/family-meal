import type { SupabaseConfig } from '../../app/supabase-config';

/** Where Vercel's daily cron calls (vercel.json `crons`). */
export const KEEP_AWAKE_PATH = '/api/keep-awake';

/**
 * Reads one recipe id so the hosted Supabase project sees database activity and isn't
 * paused (a Free project pauses after about a week of low activity, ADR 0006). It reads
 * with the anon key, which every recipe page already does, so the route needs no secret:
 * calling it costs no more than asking for a recipe page the CDN hasn't cached.
 *
 * True when the database answered.
 */
export async function pingDatabase(
  config: SupabaseConfig,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(`${config.url}/rest/v1/recipes?select=id&limit=1`, {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
