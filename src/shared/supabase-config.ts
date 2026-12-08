import { InjectionToken, PLATFORM_ID, TransferState, inject, makeStateKey } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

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
    if (!config) throw new Error('No Supabase config in the page or from /api/config.');
    return config;
  },
});

/** Reads `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Throws naming whichever is missing. */
export function supabaseConfigFromEnv(env: Record<string, string | undefined>): SupabaseConfig {
  const url = env['SUPABASE_URL']?.trim();
  const anonKey = env['SUPABASE_ANON_KEY']?.trim();
  const missing = [!url && 'SUPABASE_URL', !anonKey && 'SUPABASE_ANON_KEY'].filter(Boolean);
  if (missing.length) {
    throw new Error(
      `Set ${missing.join(' and ')} to render recipe pages (for npm start, copy .env.example to .env).`,
    );
  }
  return { url: url!.replace(/\/+$/, ''), anonKey: anonKey! };
}

/** Where a client-rendered page (the owner's /admin pages) reads the config. */
export const SUPABASE_CONFIG_PATH = '/api/config';

/**
 * An app initializer for the browser. Owner pages render on the client
 * (app.routes.server.ts), so their HTML carries no transfer state; fetch the same
 * config from the server before anything injects SUPABASE_CONFIG. Server-rendered
 * pages already have it, and fetch nothing.
 */
export async function loadSupabaseConfig(): Promise<void> {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
  const state = inject(TransferState);
  if (state.hasKey(SUPABASE_CONFIG_STATE)) return;
  try {
    const res = await fetch(SUPABASE_CONFIG_PATH, { cache: 'no-store' });
    if (res.ok) state.set(SUPABASE_CONFIG_STATE, (await res.json()) as SupabaseConfig);
  } catch {
    // Offline: SUPABASE_CONFIG throws when first used, and the page says it can't load.
  }
}
