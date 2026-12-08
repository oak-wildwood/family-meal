import {
  ChangeDetectionStrategy,
  Component,
  PendingTasks,
  afterNextRender,
  InjectionToken,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT, Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService, SignInError } from '@shared/auth/auth.service';
import { NO_ACCESS_PATH, SIGN_IN_PATH } from '@shared/auth/role.guard';

type Step = 'checking' | 'ready' | 'failed';

/** Shortest password the form takes; Supabase's own minimum is 6. */
export const MIN_PASSWORD = 8;

/**
 * Reads the address fragment the welcome page takes the invite from. A function, so each
 * visit reads the address as it is then, not as it was on the app's first visit. Tests and
 * stories provide one.
 */
export const INVITE_FRAGMENT = new InjectionToken<() => string>('INVITE_FRAGMENT', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location?.hash ?? '';
  },
});

/**
 * Where an invite lands (#101). Supabase's default invite email (the free plan can't change
 * it) links to Supabase, which signs the person in and sends them to the Site URL with the
 * session in the fragment; the site's index.html forwards that to `/admin/welcome#…`. This
 * page takes the session, asks the invited person to choose a password, then claims the
 * invite (through the role lookup) and opens what their role allows.
 *
 * Reloading after the link is used still works: the session is kept, so the form shows.
 */
@Component({
  selector: 'app-welcome-page',
  imports: [RouterLink],
  templateUrl: './welcome-page.html',
  styleUrl: './sign-in-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomePage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly readFragment = inject(INVITE_FRAGMENT);

  protected readonly minLength = MIN_PASSWORD;
  protected readonly signInPath = SIGN_IN_PATH;
  protected readonly step = signal<Step>('checking');
  protected readonly problem = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly email = () => this.auth.session()?.email ?? null;

  constructor() {
    // Admin pages render in the browser only; this runs once.
    // PendingTasks keeps the app "unstable" until the invite is checked.
    const tasks = inject(PendingTasks);
    afterNextRender(() => void tasks.run(() => this.start()));
  }

  private async start(): Promise<void> {
    const fragment = this.readFragment();
    if (!/[#&](access_token|error_code)=/.test(fragment)) {
      if (this.auth.signedIn()) this.step.set('ready');
      else this.fail('Open the invite link from your email to set up your account.');
      return;
    }
    try {
      await this.auth.acceptInvite(fragment);
      // The fragment holds the session: drop it from the address.
      this.location.replaceState('/admin/welcome');
      this.step.set('ready');
    } catch (error) {
      this.fail(error instanceof SignInError ? error.message : 'The invite couldn’t be checked.');
    }
  }

  private fail(message: string): void {
    this.problem.set(message);
    this.step.set('failed');
  }

  protected async submit(event: Event, password: string, again: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    if (password.length < MIN_PASSWORD) {
      this.problem.set(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== again) {
      this.problem.set('The two passwords don’t match.');
      return;
    }
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.auth.setPassword(password);
      const role = await this.auth.ensureRole();
      const target =
        role === 'admin'
          ? '/admin'
          : role === 'member'
            ? '/'
            : `${NO_ACCESS_PATH}?reason=${role === 'none' ? 'household' : 'unchecked'}`;
      await this.router.navigateByUrl(target, { replaceUrl: true });
    } catch (error) {
      this.problem.set(
        error instanceof SignInError ? error.message : 'The password couldn’t be saved.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
