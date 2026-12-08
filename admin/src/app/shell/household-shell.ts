import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { KitchenStore } from '../kitchen/kitchen-store';

/** A tab in the household app's navigation. */
export interface Tab {
  label: string;
  path: string;
  icon: 'plan' | 'pantry' | 'groceries' | 'recipes';
}

/** The tabs, in the design's order. Recipes is the drafts list for an admin. */
export const TABS: Tab[] = [
  { label: 'Plan', path: '/admin/plan', icon: 'plan' },
  { label: 'Pantry', path: '/admin/pantry', icon: 'pantry' },
  { label: 'Groceries', path: '/admin/groceries', icon: 'groceries' },
  { label: 'Recipes', path: '/admin/recipes', icon: 'recipes' },
];

/**
 * The household app's frame (design: "Navigation in the household app"): a bottom tab bar
 * on a phone, a slim side rail from tablet width up, and the Account sheet with Household and
 * Sign out. A member's Recipes tab opens the public recipe site, since drafts are admin work.
 */
@Component({
  selector: 'app-household-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './household-shell.html',
  styleUrl: './household-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseholdShell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly kitchen = inject(KitchenStore);
  private readonly account = viewChild.required<ElementRef<HTMLDialogElement>>('account');

  protected readonly tabs = TABS;
  protected readonly isAdmin = computed(() => this.auth.role() === 'admin');
  protected readonly accountOpen = signal(false);
  protected readonly signingOut = signal(false);

  constructor() {
    void this.kitchen.load();
    effect(() => {
      const dialog = this.account().nativeElement;
      const want = this.accountOpen();
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
  }

  protected openHousehold(): void {
    this.accountOpen.set(false);
    void this.router.navigateByUrl('/admin/household');
  }

  /** Signs out (locally even when offline) and leaves for the public recipe list. */
  protected async signOut(): Promise<void> {
    if (this.signingOut()) return;
    this.accountOpen.set(false);
    this.signingOut.set(true);
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } finally {
      this.signingOut.set(false);
    }
  }
}
