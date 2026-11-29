import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Where the owner lands after signing in. A placeholder until #68 puts the drafts list
 * (from src/app/import/) here; it exists now so the guard and sign-in have a real page.
 */
@Component({
  selector: 'app-admin-home',
  imports: [RouterLink],
  template: `
    <main class="page">
      <a class="backlink" routerLink="/">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
        All recipes
      </a>
      <h1 class="h title">Drafts</h1>
      <p class="muted">
        Signed in{{ auth.session()?.email ? ' as ' + auth.session()?.email : '' }}. Imported drafts
        will be listed here.
      </p>
      <button type="button" class="btn btn-ghost" (click)="signOut()">Sign out</button>
    </main>
  `,
  styles: `
    :host {
      display: block;
      padding-top: max(16px, env(safe-area-inset-top));
      padding-bottom: max(48px, env(safe-area-inset-bottom));
    }
    .title {
      margin: 12px 0 8px;
      font-size: 30px;
      line-height: 1.15;
    }
    .muted {
      margin: 0 0 24px;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminHome {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
