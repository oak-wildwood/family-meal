import { InjectionToken, TransferState, inject, makeStateKey } from '@angular/core';

/**
 * Where the recipes live (ADR 0001). Both values are public by design: the anon key
 * only reads, and row-level security keeps every write to the owner.
 */
export interface SupabaseConfig {
  /** Project URL, no trailing slash ("https://abc.supabase.co"). */
  url: string;
  /** The anon (or publishable) key. Never the service-role key. */
  anonKey: string;
}

/** The server writes the config here, so the browser reads the same values it rendered with. */
export const SUPABASE_CONFIG_STATE = makeStateKey<SupabaseConfig>('supabase-config');

/**
 * In the browser, the config the server rendered the page with. The server overrides
 * this with values from its environment (app.config.server.ts), read at runtime, so a
 * new project or key needs a restart, not a rebuild.
 */
export const SUPABASE_CONFIG = new InjectionToken<SupabaseConfig>('SUPABASE_CONFIG', {
  providedIn: 'root',
  factory: () => {
    const config = inject(TransferState).get(SUPABASE_CONFIG_STATE, null);
    if (!config) throw new Error('No Supabase config in the page. Was it server-rendered?');
    return config;
  },
});

/** Reads `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Throws naming whichever is missing. */
export function supabaseConfigFromEnv(env: Record<string, string | undefined>): SupabaseConfig {
  const url = env['SUPABASE_URL']?.trim();
  const anonKey = env['SUPABASE_ANON_KEY']?.trim();
  const missing = [!url && 'SUPABASE_URL', !anonKey && 'SUPABASE_ANON_KEY'].filter(Boolean);
  if (missing.length) {
    throw new Error(`Set ${missing.join(' and ')} to render recipe pages.`);
  }
  return { url: url!.replace(/\/+$/, ''), anonKey: anonKey! };
}
