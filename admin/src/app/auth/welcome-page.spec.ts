import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Router, provideRouter } from '@angular/router';
import { AuthService, SignInError } from '@shared/auth/auth.service';
import { INVITE_FRAGMENT, WelcomePage } from './welcome-page';

const LINK = '#access_token=a&refresh_token=r&expires_in=3600&type=invite';

function fakeAuth(overrides: Record<string, unknown> = {}) {
  return {
    signedIn: () => false,
    session: () => ({ email: 'pal@example.test' }),
    acceptInvite: vi.fn(async () => undefined),
    setPassword: vi.fn(async () => undefined),
    ensureRole: vi.fn(async () => 'member'),
    ...overrides,
  };
}

async function render(auth = fakeAuth(), fragment = '') {
  TestBed.configureTestingModule({
    imports: [WelcomePage],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: auth },
      { provide: INVITE_FRAGMENT, useValue: () => fragment },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const replaceState = vi.spyOn(TestBed.inject(Location), 'replaceState');
  const fixture = TestBed.createComponent(WelcomePage);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const submit = async (password: string, again = password) => {
    const [a, b] = el.querySelectorAll<HTMLInputElement>('input[type=password]');
    a.value = password;
    b.value = again;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };
  return { el, auth, navigate, replaceState, submit };
}

describe('WelcomePage', () => {
  it('takes the session from the invite redirect, drops it from the address, and asks for a password', async () => {
    const { el, auth, replaceState } = await render(fakeAuth(), LINK);
    expect(auth.acceptInvite).toHaveBeenCalledWith(LINK);
    expect(replaceState).toHaveBeenCalledWith('/admin/welcome');
    expect(el.querySelector('h1')?.textContent).toContain('Choose a password');
    expect(el.textContent).toContain('pal@example.test');
  });

  it('says so when the link has expired', async () => {
    const auth = fakeAuth({
      acceptInvite: vi.fn(async () => {
        throw new SignInError('This invite link has expired or was already used.');
      }),
    });
    const { el } = await render(auth, '#error=access_denied&error_code=otp_expired');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('expired');
    expect(el.querySelector('form')).toBeNull();
  });

  it('asks for the link when there is no invite and no session', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('Open the invite link');
  });

  it('shows the form again on a reload after the link was used', async () => {
    const { el, auth } = await render(fakeAuth({ signedIn: () => true }));
    expect(auth.acceptInvite).not.toHaveBeenCalled();
    expect(el.querySelector('form')).not.toBeNull();
  });

  it('checks the password before sending it', async () => {
    const { el, auth, submit } = await render(fakeAuth(), LINK);
    await submit('short');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('at least 8');
    await submit('long-enough-1', 'long-enough-2');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('don’t match');
    expect(auth.setPassword).not.toHaveBeenCalled();
  });

  it('saves the password, claims the invite and opens what the role allows', async () => {
    const { auth, navigate, submit } = await render(fakeAuth(), LINK);
    await submit('long-enough-1');
    expect(auth.setPassword).toHaveBeenCalledWith('long-enough-1');
    expect(auth.ensureRole).toHaveBeenCalled();
    expect(navigate).toHaveBeenLastCalledWith('/', { replaceUrl: true });
  });

  it('sends an admin to the drafts and someone with no invite to no-access', async () => {
    const admin = await render(fakeAuth({ ensureRole: vi.fn(async () => 'admin') }), LINK);
    await admin.submit('long-enough-1');
    expect(admin.navigate).toHaveBeenLastCalledWith('/admin', { replaceUrl: true });

    TestBed.resetTestingModule();
    const nobody = await render(fakeAuth({ ensureRole: vi.fn(async () => 'none') }), LINK);
    await nobody.submit('long-enough-1');
    expect(nobody.navigate).toHaveBeenLastCalledWith('/admin/no-access?reason=household', {
      replaceUrl: true,
    });
  });
});
