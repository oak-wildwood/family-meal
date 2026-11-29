import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { SUPABASE_CONFIG } from '../supabase-config';

/** A signed-in Supabase Auth session, as this app keeps it. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Seconds since the epoch, as Supabase sends it. */
  expiresAt: number;
  userId: string;
  email: string | null;
}

/** What Supabase Auth's `/token` endpoint answers. */
interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  user: { id: string; email?: string | null };
}

/** A sign-in that failed, with a message the form can show as it is. */
export class SignInError extends Error {}

/** Where the session is kept between visits. Only this origin can read it. */
export const SESSION_KEY = 'family-meal.session';

/** Refresh a token this close to expiry instead of sending it. */
const REFRESH_MARGIN_SECONDS = 60;

/**
 * The owner's sign-in (#65), with Supabase Auth's email and password grant over REST.
 * Signup is off in Supabase, so the one owner account is the only one that can sign in,
 * and row-level security keeps every draft to it.
 *
 * Only the browser has a session. On the server `session` stays null, which is why owner
 * pages render on the client (app.routes.server.ts).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SUPABASE_CONFIG);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly current = signal<Session | null>(this.load());
  /** One refresh at a time: requests that need a token while it runs wait for it. */
  private refreshing: Promise<Session | null> | null = null;

  readonly session = this.current.asReadonly();
  readonly signedIn = computed(() => this.current() !== null);

  async signIn(email: string, password: string): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.post<TokenResponse>(
          this.authUrl('token?grant_type=password'),
          { email, password },
          {
            headers: { apikey: this.config.anonKey },
          },
        ),
      );
      this.store(toSession(res));
    } catch (error) {
      throw new SignInError(signInMessage(error));
    }
  }

  /** Signs out here even when Supabase can't be reached; the token expires on its own. */
  async signOut(): Promise<void> {
    const session = this.current();
    this.store(null);
    if (!session) return;
    try {
      await firstValueFrom(
        this.http.post(this.authUrl('logout'), null, {
          headers: { apikey: this.config.anonKey, Authorization: `Bearer ${session.accessToken}` },
        }),
      );
    } catch {
      // Already signed out locally, which is what the owner asked for.
    }
  }

  /**
   * A token to send, refreshed first when it is about to expire. Null when signed out,
   * or when the refresh was refused (the session was revoked), which also signs out.
   */
  async accessToken(): Promise<string | null> {
    const session = this.current();
    if (!session) return null;
    if (session.expiresAt - nowSeconds() > REFRESH_MARGIN_SECONDS) return session.accessToken;
    return (await this.refresh())?.accessToken ?? null;
  }

  /** Headers for a Supabase REST call as the owner. Throws when signed out. */
  async headers(): Promise<Record<string, string>> {
    const token = await this.accessToken();
    if (!token) throw new Error('Signed out');
    return { apikey: this.config.anonKey, Authorization: `Bearer ${token}` };
  }

  private refresh(): Promise<Session | null> {
    this.refreshing ??= this.doRefresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async doRefresh(): Promise<Session | null> {
    const session = this.current();
    if (!session) return null;
    try {
      const res = await firstValueFrom(
        this.http.post<TokenResponse>(
          this.authUrl('token?grant_type=refresh_token'),
          { refresh_token: session.refreshToken },
          { headers: { apikey: this.config.anonKey } },
        ),
      );
      const next = toSession(res);
      this.store(next);
      return next;
    } catch (error) {
      // Refused (400/401): the refresh token is spent or revoked, so sign out. Anything
      // else (offline, 5xx) keeps the session to try again later.
      if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 401)) {
        this.store(null);
      }
      return null;
    }
  }

  private authUrl(path: string): string {
    return `${this.config.url}/auth/v1/${path}`;
  }

  private load(): Session | null {
    if (!this.browser) return null;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const parsed = raw ? (JSON.parse(raw) as Session) : null;
      return parsed?.accessToken && parsed.refreshToken ? parsed : null;
    } catch {
      return null;
    }
  }

  private store(session: Session | null): void {
    this.current.set(session);
    if (!this.browser) return;
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // Private mode or storage blocked: signed in for this visit only.
    }
  }
}

function toSession(res: TokenResponse): Session {
  return {
    accessToken: res.access_token,
    refreshToken: res.refresh_token,
    expiresAt: res.expires_at ?? nowSeconds() + res.expires_in,
    userId: res.user.id,
    email: res.user.email ?? null,
  };
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function signInMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 400 || error.status === 401) return 'That email and password don’t match.';
    if (error.status === 429) return 'Too many tries. Wait a minute and try again.';
    if (error.status === 0) return 'Can’t reach the server. Check your connection.';
  }
  return 'Sign-in failed. Try again.';
}
