import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService, SignInError } from '@shared/auth/auth.service';
import { afterSignIn } from '@shared/auth/role.guard';

/**
 * Sign-in for the household. The design leaves sign-in out of scope (#61's brief), so this
 * is a plain form in the site's existing styles.
 */
@Component({
  selector: 'app-sign-in-page',
  imports: [RouterLink],
  templateUrl: './sign-in-page.html',
  styleUrl: './sign-in-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** The admin page that sent us here, bound from the query by withComponentInputBinding. */
  readonly next = input<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(event: Event, email: string, password: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signIn(email.trim(), password);
      await this.router.navigateByUrl(afterSignIn(this.next()), { replaceUrl: true });
    } catch (error) {
      this.error.set(error instanceof SignInError ? error.message : 'Sign-in failed. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
