import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { HouseholdPage } from './household-page';
import { HouseholdError, HouseholdStore, Invite, Person } from './household-store';

const ME: Person = { userId: 'me', email: 'admin@example.test', role: 'admin', joinedAt: 'x' };
const PAL: Person = { userId: 'pal', email: 'pal@example.test', role: 'member', joinedAt: 'y' };
const OPEN: Invite = { id: 'i1', email: 'new@example.test', role: 'member', createdAt: 'z' };

function fakeStore(overrides: Partial<Record<keyof HouseholdStore, unknown>> = {}) {
  return {
    people: vi.fn(async () => [ME, PAL]),
    invites: vi.fn(async () => [OPEN]),
    invite: vi.fn(async (email: string, role: string) => ({
      id: 'i2',
      email,
      role,
      createdAt: 'n',
    })),
    cancelInvite: vi.fn(async () => undefined),
    setRole: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    ...overrides,
  };
}

async function render(store = fakeStore(), url = 'https://abcd1234.supabase.co') {
  TestBed.configureTestingModule({
    imports: [HouseholdPage],
    providers: [
      provideRouter([]),
      { provide: HouseholdStore, useValue: store },
      { provide: AuthService, useValue: { session: () => ({ userId: 'me' }) } },
      { provide: SUPABASE_CONFIG, useValue: { url, anonKey: 'k' } },
    ],
  });
  const fixture = TestBed.createComponent(HouseholdPage);
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
  return { el, store, button, settle };
}

describe('HouseholdPage', () => {
  it('lists people and open invites, with no actions on yourself', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('section:first-of-type li')];
    expect(rows.map((r) => r.querySelector('.email')?.textContent)).toEqual([
      'admin@example.test',
      'pal@example.test',
    ]);
    expect(rows[0].textContent).toContain('You');
    expect(rows[0].querySelector('button')).toBeNull();
    expect(rows[1].textContent).toContain('Make admin');
    expect(el.textContent).toContain('new@example.test');
  });

  it('adds an invite and says where to send the email', async () => {
    const { el, store, settle } = await render();
    const email = el.querySelector<HTMLInputElement>('input[type=email]')!;
    email.value = 'friend@example.test';
    el.querySelector<HTMLSelectElement>('select')!.value = 'admin';
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(store.invite).toHaveBeenCalledWith('friend@example.test', 'admin');
    const note = el.querySelector('.note')!;
    expect(note.textContent).toContain('Invite user');
    expect(note.textContent).toContain('friend@example.test');
    expect(note.querySelector('a')?.getAttribute('href')).toBe(
      'https://supabase.com/dashboard/project/abcd1234/auth/users',
    );
    expect(email.value).toBe('');
  });

  it('leaves the dashboard link out on the local stack', async () => {
    const { el, settle } = await render(fakeStore(), 'http://127.0.0.1:54321');
    el.querySelector<HTMLInputElement>('input[type=email]')!.value = 'friend@example.test';
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.querySelector('.note')).not.toBeNull();
    expect(el.querySelector('.note a')).toBeNull();
  });

  it('changes a role', async () => {
    const { el, store, button, settle } = await render();
    button('Make admin')!.click();
    await settle();
    expect(store.setRole).toHaveBeenCalledWith(PAL.userId, 'admin');
    expect(el.textContent).toContain('Make member');
  });

  it('removes someone only on a second tap', async () => {
    const { el, store, button, settle } = await render();
    button('Remove')!.click();
    await settle();
    expect(store.remove).not.toHaveBeenCalled();
    button('Tap to remove')!.click();
    await settle();
    expect(store.remove).toHaveBeenCalledWith('pal');
    expect(el.textContent).not.toContain('pal@example.test');
  });

  it('cancels an invite', async () => {
    const { el, store, button, settle } = await render();
    button('Cancel invite')!.click();
    await settle();
    expect(store.cancelInvite).toHaveBeenCalledWith('i1');
    expect(el.textContent).toContain('No open invites.');
  });

  it('shows why a change was refused', async () => {
    const store = fakeStore({
      setRole: vi.fn(async () => {
        throw new HouseholdError('last_admin', 'The household needs an admin.');
      }),
    });
    const { el, button, settle } = await render(store);
    button('Make admin')!.click();
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('needs an admin');
  });

  it('offers a retry when the household can’t load', async () => {
    const store = fakeStore({
      people: vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue([ME]),
    });
    const { el, button, settle } = await render(store);
    expect(el.textContent).toContain('couldn’t load');
    button('Try again')!.click();
    await settle();
    expect(el.textContent).toContain('admin@example.test');
  });
});
