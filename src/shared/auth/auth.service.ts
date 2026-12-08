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

/** A household role (ADR 0007). Anyone without one is a public viewer. */
export type Role = 'admin' | 'member';

/** What the role lookup found: a role, no membership, or `unknown` when it couldn't ask. */
export type RoleState = Role | 'none' | 'unknown';

/** A sign-in that failed, with a message the form can show as it is. */
export class SignInError extends Error {}

/** Where the session is kept between visits. Only this origin can read it. */
export const SESSION_KEY = 'family-meal.session';

/** Refresh a token this close to expiry instead of sending it. */
const REFRESH_MARGIN_SECONDS = 60;

/**
 * Sign-in (#65), with Supabase Auth's email and password grant over REST, and the signed-in
 * user's household role (ADR 0007). Signup is off in Supabase, so only invited accounts can
 * sign in, and row-level security decides what each one can read and write.
 *
 * Only the browser has a session. On the server `session` stays null, which is why admin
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

  /** The role lookup for the signed-in user, once it has answered; null before. */
  private readonly roleFound = signal<{ userId: string; state: RoleState } | null>(null);
  /** The lookup in flight, and whose it is, so another user never gets its answer. */
  private roleLoading: { userId: string; promise: Promise<RoleState> } | null = null;

  /** What the lookup found for whoever is signed in now; null until it answers. */
  readonly roleState = computed<RoleState | null>(() => {
    const found = this.roleFound();
    const session = this.current();
    return found && session && found.userId === session.userId ? found.state : null;
  });
  /** The signed-in user's household role, or null (signed out, no household, not loaded). */
  readonly role = computed<Role | null>(() => {
    const state = this.roleState();
    return state === 'admin' || state === 'member' ? state : null;
  });

  /**
   * Looks up the signed-in user's role in `household_members` (ADR 0007), once per sign-in.
   * Read from the table, not the token, so a removed member loses access on their next visit.
   * `unknown` when the lookup failed (offline); that is not remembered, so the next call asks
   * again. It loads on demand, when a guard or a page asks, not at sign-in or start-up: public
   * pages then make no extra request for signed-out visitors, and every screen that needs the
   * role asks for it.
   */
  ensureRole(): Promise<RoleState> {
    const session = this.current();
    if (!session) return Promise.resolve('none');
    const known = this.roleState();
    if (known && known !== 'unknown') return Promise.resolve(known);
    if (this.roleLoading?.userId !== session.userId) {
      const loading = {
        userId: session.userId,
        promise: this.lookUpRole(session.userId).finally(() => {
          if (this.roleLoading === loading) this.roleLoading = null;
        }),
      };
      this.roleLoading = loading;
    }
    return this.roleLoading.promise;
  }

  private async lookUpRole(userId: string): Promise<RoleState> {
    let state: RoleState;
    try {
      const rows = await firstValueFrom(
        this.http.get<{ role: Role }[]>(
          `${this.config.url}/rest/v1/household_members?select=role` +
            `&user_id=eq.${encodeURIComponent(userId)}&order=created_at.asc&limit=1`,
          { headers: await this.headers() },
        ),
      );
      state = rows[0]?.role ?? (await this.claimInvite()) ?? 'none';
    } catch {
      state = 'unknown';
    }
    // Someone else may have signed in meanwhile; their own lookup answers for them.
    if (this.current()?.userId === userId) this.roleFound.set({ userId, state });
    return state;
  }

  /**
   * Turns an invite for this account's verified email into a membership (#101), the first
   * time an invited person signs in. Their role, or null when there is no invite.
   */
  private async claimInvite(): Promise<Role | null> {
    return firstValueFrom(
      this.http.post<Role | null>(
        `${this.config.url}/rest/v1/rpc/claim_invite`,
        {},
        {
          headers: await this.headers(),
        },
      ),
    );
  }

  /**
   * Signs in from an invite (#101). Supabase's default invite email (the free plan can't use a
   * custom one) links to Supabase, which verifies the one-time link and sends the browser to
   * the site with the session in the address fragment
   * (`#access_token=…&refresh_token=…&type=invite`), or `#error_code=…` when the link expired
   * or was used. The fragment never reaches a server, and the token is checked here by asking
   * Supabase whose it is.
   */
  async acceptInvite(fragment: string): Promise<void> {
    const params = new URLSearchParams(fragment.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (params.get('error_code') || !accessToken || !refreshToken) {
      throw new SignInError(
        'This invite link has expired or was already used. Ask the household’s admin to send a new one.',
      );
    }
    try {
      const user = await firstValueFrom(
        this.http.get<TokenResponse['user']>(this.authUrl('user'), {
          headers: { apikey: this.config.anonKey, Authorization: `Bearer ${accessToken}` },
        }),
      );
      const expiresAt = Number(params.get('expires_at'));
      const expiresIn = Number(params.get('expires_in'));
      this.store({
        accessToken,
        refreshToken,
        expiresAt: expiresAt > 0 ? expiresAt : nowSeconds() + (expiresIn > 0 ? expiresIn : 0),
        userId: user.id,
        email: user.email ?? null,
      });
    } catch (error) {
      throw new SignInError(inviteMessage(error));
    }
  }

  /** Sets the signed-in account's password, as an invited person's first step. */
  async setPassword(password: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http.put(this.authUrl('user'), { password }, { headers: await this.headers() }),
      );
    } catch (error) {
      throw new SignInError(passwordMessage(error));
    }
  }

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

function inviteMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 0)
    return 'You’re offline. Open the invite link again when you’re connected.';
  if (error instanceof HttpErrorResponse && error.status < 500)
    return 'This invite link has expired or was already used. Ask the household’s admin to send a new one.';
  return 'The invite couldn’t be checked. Try the link again in a minute.';
}

function passwordMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'You’re offline. Try again when you’re connected.';
    if (error.status === 422) {
      const detail = error.error?.msg ?? error.error?.message;
      return typeof detail === 'string' && detail
        ? `That password wasn’t accepted: ${detail}`
        : 'That password wasn’t accepted. Try a longer one.';
    }
  }
  if (error instanceof Error && error.message === 'Signed out')
    return 'The invite session ended. Open the invite link again.';
  return 'The password couldn’t be saved. Try again in a minute.';
}
