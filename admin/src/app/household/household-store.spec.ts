import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@shared/auth/auth.service';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { HouseholdError, HouseholdStore, dashboardUsersUrl } from './household-store';

const SUPABASE = 'https://project.example.test';
const tick = () => new Promise((resolve) => setTimeout(resolve));

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SUPABASE_CONFIG, useValue: { url: SUPABASE, anonKey: 'anon-key' } },
      {
        provide: AuthService,
        useValue: { headers: async () => ({ apikey: 'anon-key', Authorization: 'Bearer t' }) },
      },
    ],
  });
  return { store: TestBed.inject(HouseholdStore), http: TestBed.inject(HttpTestingController) };
}

const refuse = (http: HttpTestingController, body: object, status = 400) =>
  http.expectOne(() => true).flush(body, { status, statusText: 'Bad Request' });

describe('HouseholdStore', () => {
  it('lists the household’s people', async () => {
    const { store, http } = setup();
    const people = store.people();
    await tick();
    const req = http.expectOne(`${SUPABASE}/rest/v1/rpc/household_people`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer t');
    req.flush([
      { user_id: 'u1', email: 'admin@example.test', role: 'admin', joined_at: '2026-12-01' },
    ]);
    expect(await people).toEqual([
      { userId: 'u1', email: 'admin@example.test', role: 'admin', joinedAt: '2026-12-01' },
    ]);
  });

  it('lists only open invites', async () => {
    const { store, http } = setup();
    const invites = store.invites();
    await tick();
    const req = http.expectOne((r) => r.url.includes('/rest/v1/household_invites?'));
    expect(req.request.url).toContain('claimed_at=is.null');
    req.flush([{ id: 'i1', email: 'pal@example.test', role: 'member', created_at: 'x' }]);
    expect(await invites).toEqual([
      { id: 'i1', email: 'pal@example.test', role: 'member', createdAt: 'x' },
    ]);
  });

  it('adds an invite with the address tidied', async () => {
    const { store, http } = setup();
    const added = store.invite('  Pal@Example.test ', 'admin');
    await tick();
    const req = http.expectOne((r) => r.url.includes('/rest/v1/household_invites?'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'pal@example.test', role: 'admin' });
    expect(req.request.headers.get('Prefer')).toBe('return=representation');
    req.flush([{ id: 'i2', email: 'pal@example.test', role: 'admin', created_at: 'x' }]);
    expect((await added).id).toBe('i2');
  });

  it('says when an email already has an invite', async () => {
    const { store, http } = setup();
    const added = store.invite('pal@example.test', 'member');
    await tick();
    refuse(http, { code: '23505' }, 409);
    await expect(added).rejects.toMatchObject({ reason: 'duplicate' });
  });

  it('changes a role, and names the last-admin and own-role refusals', async () => {
    const { store, http } = setup();
    const ok = store.setRole('u2', 'admin');
    await tick();
    const req = http.expectOne((r) => r.url.includes('household_members?user_id=eq.u2'));
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ role: 'admin' });
    req.flush([{ user_id: 'u2' }]);
    await ok;

    const last = store.setRole('u2', 'member');
    await tick();
    refuse(http, { hint: 'last_admin' });
    await expect(last).rejects.toMatchObject({ reason: 'last_admin' });

    const own = store.setRole('u1', 'member');
    await tick();
    refuse(http, { hint: 'own_role' });
    await expect(own).rejects.toBeInstanceOf(HouseholdError);
    await expect(own).rejects.toMatchObject({ reason: 'own_role' });
  });

  it('treats a change that touched no row as failed', async () => {
    const { store, http } = setup();
    const removed = store.remove('u9');
    await tick();
    const req = http.expectOne((r) => r.url.includes('household_members?user_id=eq.u9'));
    expect(req.request.method).toBe('DELETE');
    req.flush([]);
    await expect(removed).rejects.toMatchObject({ reason: 'unavailable' });
  });

  it('says so when offline', async () => {
    const { store, http } = setup();
    const invites = store.invites();
    await tick();
    http.expectOne(() => true).error(new ProgressEvent('error'));
    await expect(invites).rejects.toMatchObject({ reason: 'offline' });
  });
});

describe('dashboardUsersUrl', () => {
  it('links a hosted project’s Users page, and nothing else', () => {
    expect(dashboardUsersUrl('https://abcd1234.supabase.co')).toBe(
      'https://supabase.com/dashboard/project/abcd1234/auth/users',
    );
    expect(dashboardUsersUrl('http://127.0.0.1:54321')).toBeNull();
    expect(dashboardUsersUrl('https://abcd.supabase.co.example.test')).toBeNull();
  });
});
