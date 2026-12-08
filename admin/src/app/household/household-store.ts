import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService, Role } from '@shared/auth/auth.service';
import { SUPABASE_CONFIG } from '@shared/supabase-config';

/** Someone in the household, with the email they sign in with (there are no profiles). */
export interface Person {
  userId: string;
  email: string;
  role: Role;
  joinedAt: string;
}

/** An invite nobody has claimed yet. */
export interface Invite {
  id: string;
  email: string;
  role: Role;
  createdAt: string;
}

export type HouseholdProblem =
  'duplicate' | 'bad_email' | 'last_admin' | 'own_role' | 'offline' | 'unavailable';

/** A refused or failed change, with a message the page can show as it is. */
export class HouseholdError extends Error {
  constructor(
    readonly reason: HouseholdProblem,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The admin's view of the household (#101): its people and open invites, through RLS
 * (ADR 0007). Who may do what is the database's call; this only says why it refused.
 */
@Injectable({ providedIn: 'root' })
export class HouseholdStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly config = inject(SUPABASE_CONFIG);

  async people(): Promise<Person[]> {
    const rows = await this.request<
      { user_id: string; email: string; role: Role; joined_at: string }[]
    >('POST', 'rpc/household_people', {});
    return rows.map((r) => ({
      userId: r.user_id,
      email: r.email,
      role: r.role,
      joinedAt: r.joined_at,
    }));
  }

  async invites(): Promise<Invite[]> {
    const rows = await this.request<
      { id: string; email: string; role: Role; created_at: string }[]
    >(
      'GET',
      'household_invites?select=id,email,role,created_at&claimed_at=is.null&order=created_at.asc',
    );
    return rows.map((r) => ({ id: r.id, email: r.email, role: r.role, createdAt: r.created_at }));
  }

  /** Adds an invite to the admin's household (the database fills in which). */
  async invite(email: string, role: Role): Promise<Invite> {
    const [row] = await this.request<
      { id: string; email: string; role: Role; created_at: string }[]
    >('POST', 'household_invites?select=id,email,role,created_at', {
      email: email.trim().toLowerCase(),
      role,
    });
    return { id: row.id, email: row.email, role: row.role, createdAt: row.created_at };
  }

  async cancelInvite(id: string): Promise<void> {
    await this.request('DELETE', `household_invites?id=eq.${encodeURIComponent(id)}`);
  }

  async setRole(userId: string, role: Role): Promise<void> {
    const rows = await this.request<unknown[]>(
      'PATCH',
      `household_members?user_id=eq.${encodeURIComponent(userId)}&select=user_id`,
      { role },
    );
    if (rows.length === 0) throw unavailable();
  }

  /** Removes someone. They keep their login but read like the public from their next request. */
  async remove(userId: string): Promise<void> {
    const rows = await this.request<unknown[]>(
      'DELETE',
      `household_members?user_id=eq.${encodeURIComponent(userId)}&select=user_id`,
    );
    if (rows.length === 0) throw unavailable();
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      const headers = { ...(await this.auth.headers()), Prefer: 'return=representation' };
      return await firstValueFrom(
        this.http.request<T>(method, `${this.config.url}/rest/v1/${path}`, { body, headers }),
      );
    } catch (error) {
      throw toHouseholdError(error);
    }
  }
}

function unavailable(): HouseholdError {
  return new HouseholdError('unavailable', 'That change didn’t go through. Reload and try again.');
}

function toHouseholdError(error: unknown): HouseholdError {
  if (error instanceof HttpErrorResponse) {
    const { code, hint } = (error.error ?? {}) as { code?: string; hint?: string };
    if (hint === 'last_admin')
      return new HouseholdError(
        'last_admin',
        'The household needs an admin. Make someone else an admin first.',
      );
    if (hint === 'own_role')
      return new HouseholdError('own_role', 'Another admin has to change your role.');
    if (code === '23505')
      return new HouseholdError('duplicate', 'That email already has an invite.');
    if (code === '23514') return new HouseholdError('bad_email', 'Enter an email address.');
    if (error.status === 0)
      return new HouseholdError('offline', 'You’re offline. Try again when you’re connected.');
  }
  return unavailable();
}

/**
 * The Supabase dashboard's Users page for the hosted project, where invite emails are sent
 * from (ADR 0007); null for any other Supabase URL, such as the local stack.
 */
export function dashboardUsersUrl(supabaseUrl: string): string | null {
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(supabaseUrl)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}/auth/users` : null;
}
