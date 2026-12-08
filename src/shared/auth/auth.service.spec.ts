import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase-config';
import { AuthService, SESSION_KEY, Session, SignInError } from './auth.service';

const SUPABASE = 'https://project.example.test';
const now = () => Math.floor(Date.now() / 1000);

function setup(stored?: Session) {
  localStorage.clear();
  if (stored) localStorage.setItem(SESSION_KEY, JSON.stringify(stored));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SUPABASE_CONFIG, useValue: { url: SUPABASE, anonKey: 'anon-key' } },
    ],
  });
  return { auth: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController) };
}

const token = (access: string, expiresIn = 3600) => ({
  access_token: access,
  refresh_token: `refresh-${access}`,
  expires_in: expiresIn,
  expires_at: now() + expiresIn,
  user: { id: 'owner-id', email: 'owner@example.test' },
});

const session = (expiresAt: number): Session => ({
  accessToken: 'old',
  refreshToken: 'refresh-old',
  expiresAt,
  userId: 'owner-id',
  email: 'owner@example.test',
});

/** Lets the service's awaits run until it has sent its next request. */
const tick = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => localStorage.clear());

describe('AuthService', () => {
  it('signs in with the password grant and keeps the session', async () => {
    const { auth, http } = setup();
    const done = auth.signIn('owner@example.test', 'secret');
    const req = http.expectOne(`${SUPABASE}/auth/v1/token?grant_type=password`);
    expect(req.request.body).toEqual({ email: 'owner@example.test', password: 'secret' });
    expect(req.request.headers.get('apikey')).toBe('anon-key');
    req.flush(token('first'));
    await done;
    expect(auth.signedIn()).toBe(true);
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!).accessToken).toBe('first');
    expect(await auth.accessToken()).toBe('first');
  });

  it('says plainly when the password is wrong', async () => {
    const { auth, http } = setup();
    const done = auth.signIn('owner@example.test', 'wrong');
    http
      .expectOne(() => true)
      .flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
    await expect(done).rejects.toThrow(SignInError);
    await expect(done).rejects.toThrow('That email and password don’t match.');
    expect(auth.signedIn()).toBe(false);
  });

  it('picks up a session kept from an earlier visit', () => {
    const { auth } = setup(session(now() + 3600));
    expect(auth.signedIn()).toBe(true);
  });

  it('refreshes a token about to expire, once for concurrent callers', async () => {
    const { auth, http } = setup(session(now() + 10));
    const a = auth.accessToken();
    const b = auth.accessToken();
    await tick();
    const req = http.expectOne(`${SUPABASE}/auth/v1/token?grant_type=refresh_token`);
    expect(req.request.body).toEqual({ refresh_token: 'refresh-old' });
    req.flush(token('fresh'));
    expect(await a).toBe('fresh');
    expect(await b).toBe('fresh');
    http.verify();
  });

  it('signs out when the refresh is refused', async () => {
    const { auth, http } = setup(session(now() - 10));
    const result = auth.accessToken();
    await tick();
    http.expectOne(() => true).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBeNull();
    expect(auth.signedIn()).toBe(false);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('keeps the session when the refresh fails for another reason', async () => {
    const { auth, http } = setup(session(now() - 10));
    const result = auth.accessToken();
    await tick();
    http.expectOne(() => true).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(await result).toBeNull();
    expect(auth.signedIn()).toBe(true);
  });

  it('signs out locally even when Supabase is unreachable', async () => {
    const { auth, http } = setup(session(now() + 3600));
    const done = auth.signOut();
    const req = http.expectOne(`${SUPABASE}/auth/v1/logout`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer old');
    req.error(new ProgressEvent('error'));
    await done;
    expect(auth.signedIn()).toBe(false);
  });

  it('builds owner headers, and refuses when signed out', async () => {
    const signedIn = setup(session(now() + 3600)).auth;
    expect(await signedIn.headers()).toEqual({ apikey: 'anon-key', Authorization: 'Bearer old' });
    TestBed.resetTestingModule();
    await expect(setup().auth.headers()).rejects.toThrow('Signed out');
  });

  describe('ensureRole', () => {
    const ROLE_URL = `${SUPABASE}/rest/v1/household_members?select=role&user_id=eq.owner-id&order=created_at.asc&limit=1`;

    it('is none when signed out, without asking', async () => {
      const { auth, http } = setup();
      expect(await auth.ensureRole()).toBe('none');
      http.verify();
      expect(auth.role()).toBeNull();
    });

    it('reads the role from household_members, once for concurrent callers', async () => {
      const { auth, http } = setup(session(now() + 3600));
      expect(auth.role()).toBeNull();
      const a = auth.ensureRole();
      const b = auth.ensureRole();
      await tick();
      const req = http.expectOne(ROLE_URL);
      expect(req.request.headers.get('Authorization')).toBe('Bearer old');
      req.flush([{ role: 'admin' }]);
      expect(await a).toBe('admin');
      expect(await b).toBe('admin');
      expect(auth.role()).toBe('admin');
      expect(await auth.ensureRole()).toBe('admin');
      http.verify();
    });

    it('claims an invite when the account is in no household yet', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const found = auth.ensureRole();
      await tick();
      http.expectOne(ROLE_URL).flush([]);
      await tick();
      const claim = http.expectOne(`${SUPABASE}/rest/v1/rpc/claim_invite`);
      expect(claim.request.method).toBe('POST');
      claim.flush('member');
      expect(await found).toBe('member');
      expect(auth.role()).toBe('member');
    });

    it('is none for an account in no household and with no invite', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const found = auth.ensureRole();
      await tick();
      http.expectOne(ROLE_URL).flush([]);
      await tick();
      http.expectOne(`${SUPABASE}/rest/v1/rpc/claim_invite`).flush(null);
      expect(await found).toBe('none');
      expect(auth.role()).toBeNull();
      expect(auth.roleState()).toBe('none');
    });

    it('is unknown when the lookup fails, and asks again next time', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const first = auth.ensureRole();
      await tick();
      http.expectOne(ROLE_URL).flush(null, { status: 0, statusText: 'Offline' });
      expect(await first).toBe('unknown');
      const second = auth.ensureRole();
      await tick();
      http.expectOne(ROLE_URL).flush([{ role: 'member' }]);
      expect(await second).toBe('member');
    });

    it('never hands a pending lookup to a user who signed in meanwhile', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const first = auth.ensureRole();
      await tick();
      const firstReq = http.expectOne(ROLE_URL);
      // Someone else signs in before the first lookup answers.
      const done = auth.signIn('other@example.test', 'secret');
      http
        .expectOne(`${SUPABASE}/auth/v1/token?grant_type=password`)
        .flush({ ...token('other'), user: { id: 'other-id', email: 'other@example.test' } });
      await done;
      const second = auth.ensureRole();
      await tick();
      http.expectOne((r) => r.url.includes('user_id=eq.other-id')).flush([{ role: 'member' }]);
      firstReq.flush([{ role: 'admin' }]);
      expect(await first).toBe('admin');
      expect(await second).toBe('member');
      expect(auth.role()).toBe('member');
    });

    it('forgets the role on sign-out', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const found = auth.ensureRole();
      await tick();
      http.expectOne(ROLE_URL).flush([{ role: 'admin' }]);
      await found;
      const out = auth.signOut();
      http.match(() => true).forEach((r) => r.flush({}));
      await out;
      expect(auth.role()).toBeNull();
    });
  });

  describe('invites', () => {
    it('signs in from the invite redirect, checking whose token it is', async () => {
      const { auth, http } = setup();
      const done = auth.acceptInvite(
        '#access_token=at-1&expires_at=4000000000&expires_in=3600&refresh_token=rt-1&token_type=bearer&type=invite',
      );
      const req = http.expectOne(`${SUPABASE}/auth/v1/user`);
      expect(req.request.method).toBe('GET');
      expect(req.request.headers.get('Authorization')).toBe('Bearer at-1');
      req.flush({ id: 'invited', email: 'pal@example.test' });
      await done;
      expect(auth.session()).toEqual({
        accessToken: 'at-1',
        refreshToken: 'rt-1',
        expiresAt: 4000000000,
        userId: 'invited',
        email: 'pal@example.test',
      });
    });

    it('says plainly when the invite link is spent', async () => {
      const { auth, http } = setup();
      await expect(
        auth.acceptInvite('#error=access_denied&error_code=otp_expired&error_description=x'),
      ).rejects.toThrow('expired or was already used');
      http.expectNone(() => true);
      expect(auth.signedIn()).toBe(false);
    });

    it('stays signed out when Supabase refuses the token', async () => {
      const { auth, http } = setup();
      const done = auth.acceptInvite('#access_token=bad&refresh_token=rt&expires_in=3600');
      http.expectOne(() => true).flush({}, { status: 401, statusText: 'Unauthorized' });
      await expect(done).rejects.toThrow('expired or was already used');
      expect(auth.signedIn()).toBe(false);
    });

    it('sets the password, and passes on why one was refused', async () => {
      const { auth, http } = setup(session(now() + 3600));
      const ok = auth.setPassword('long-enough-1');
      await tick();
      const req = http.expectOne(`${SUPABASE}/auth/v1/user`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ password: 'long-enough-1' });
      req.flush({});
      await ok;

      const weak = auth.setPassword('password1');
      await tick();
      http
        .expectOne(() => true)
        .flush(
          { code: 'weak_password', msg: 'Password is known to be weak' },
          { status: 422, statusText: 'Unprocessable' },
        );
      await expect(weak).rejects.toThrow('known to be weak');
    });
  });
});
