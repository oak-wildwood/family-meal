import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { NoAccessPage } from './no-access-page';

async function render(reason?: string, next?: string) {
  const signOut = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    imports: [NoAccessPage],
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { session: () => ({ email: 'member@example.test' }), signOut },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(NoAccessPage);
  if (reason) fixture.componentRef.setInput('reason', reason);
  if (next) fixture.componentRef.setInput('next', next);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(name));
  return { el, button, signOut, navigate, fixture };
}

describe('NoAccessPage', () => {
  it('tells a member the page is for the admin, and who is signed in', async () => {
    const { el, button } = await render('admin');
    expect(el.querySelector('h1')?.textContent).toContain('admin');
    expect(el.textContent).toContain('Signed in as member@example.test');
    expect(button('Try again')).toBeUndefined();
  });

  it('treats an unknown reason as the admin one', async () => {
    const { el } = await render('something-else');
    expect(el.querySelector('h1')?.textContent).toContain('admin');
  });

  it('asks someone in no household to get an invite', async () => {
    const { el } = await render('household');
    expect(el.textContent).toContain('invite you');
  });

  it('offers to try again when the check failed, back to the page that was refused', async () => {
    const { button, navigate } = await render('unchecked', '/admin/drafts/abc');
    button('Try again')!.click();
    expect(navigate).toHaveBeenCalledWith('/admin/drafts/abc', { replaceUrl: true });
  });

  it('never tries again somewhere off the site', async () => {
    const { button, navigate } = await render('unchecked', '//elsewhere.example.test');
    button('Try again')!.click();
    expect(navigate).toHaveBeenCalledWith('/admin', { replaceUrl: true });
  });

  it('signs out and goes home', async () => {
    const { button, signOut, navigate, fixture } = await render('admin');
    button('Sign out')!.click();
    await fixture.whenStable();
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true });
  });
});
