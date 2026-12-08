import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { NoAccessReason } from '@shared/auth/role.guard';

const COPY: Record<NoAccessReason, { title: string; text: string }> = {
  admin: {
    title: 'This page is for the household’s admin',
    text: 'Your account can read the recipes, but drafts, imports and edits are for an admin. Ask the household’s admin if you need more.',
  },
  household: {
    title: 'This page is for the household',
    text: 'Your account isn’t in the household yet. Ask the household’s admin to invite you.',
  },
  unchecked: {
    title: 'Couldn’t check your account',
    text: 'The site couldn’t reach the server to see what your account can open. Check your connection and try again.',
  },
};

/**
 * Where the role guards send someone signed in without the role a page needs (ADR 0007),
 * instead of a page of errors. Offers the way out (sign out, all recipes) and, when the
 * check itself failed, a retry.
 */
@Component({
  selector: 'app-no-access-page',
  imports: [RouterLink],
  templateUrl: './no-access-page.html',
  styleUrl: './sign-in-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccessPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** `?reason=`, bound from the query by withComponentInputBinding. */
  readonly reason = input<string>();
  /** `?next=`: the page that was refused, for Try again. */
  readonly next = input<string>();

  protected readonly kind = computed<NoAccessReason>(() => {
    const r = this.reason();
    return r === 'household' || r === 'unchecked' ? r : 'admin';
  });
  protected readonly copy = computed(() => COPY[this.kind()]);
  protected readonly email = computed(() => this.auth.session()?.email ?? null);
  protected readonly busy = signal(false);

  protected async retry(): Promise<void> {
    const next = this.next();
    await this.router.navigateByUrl(
      next?.startsWith('/') && !next.startsWith('//') ? next : '/admin',
      {
        replaceUrl: true,
      },
    );
  }

  protected async signOut(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } finally {
      this.busy.set(false);
    }
  }
}
