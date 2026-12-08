import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService, Role } from '@shared/auth/auth.service';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import {
  HouseholdError,
  HouseholdStore,
  Invite,
  Person,
  dashboardUsersUrl,
} from './household-store';

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', member: 'Member' };

/**
 * `/admin/household` (#101): who is in the household, open invites, and a form to add one.
 * The invite email itself is sent from the Supabase dashboard for now (ADR 0007), so after
 * adding an invite the page says where.
 */
@Component({
  selector: 'app-household-page',
  imports: [RouterLink],
  templateUrl: './household-page.html',
  styleUrl: './household-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseholdPage {
  private readonly store = inject(HouseholdStore);
  private readonly auth = inject(AuthService);

  protected readonly roleLabel = ROLE_LABEL;
  protected readonly dashboard = dashboardUsersUrl(inject(SUPABASE_CONFIG).url);
  protected readonly me = computed(() => this.auth.session()?.userId ?? null);

  protected readonly people = signal<Person[] | null>(null);
  protected readonly invites = signal<Invite[] | null>(null);
  protected readonly failed = signal(false);
  /** Why the last change was refused. */
  protected readonly problem = signal<string | null>(null);
  /** The address just invited, for the "now send the email" note. */
  protected readonly invited = signal<string | null>(null);
  /** The person whose Remove is waiting for a second tap. */
  protected readonly confirming = signal<string | null>(null);
  /** A change is in flight; buttons wait for it. */
  protected readonly busy = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      const [people, invites] = await Promise.all([this.store.people(), this.store.invites()]);
      this.people.set(people);
      this.invites.set(invites);
    } catch {
      this.failed.set(true);
    }
  }

  protected async invite(event: Event, form: HTMLFormElement, email: string, role: string) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    await this.change(async () => {
      const invite = await this.store.invite(address, role === 'admin' ? 'admin' : 'member');
      this.invites.update((list) => [...(list ?? []), invite]);
      this.invited.set(invite.email);
      form.reset();
    });
  }

  protected cancelInvite(invite: Invite): Promise<void> {
    return this.change(async () => {
      await this.store.cancelInvite(invite.id);
      this.invites.update((list) => list?.filter((i) => i.id !== invite.id) ?? null);
      if (this.invited() === invite.email) this.invited.set(null);
    });
  }

  protected setRole(person: Person, role: Role): Promise<void> {
    return this.change(async () => {
      await this.store.setRole(person.userId, role);
      this.people.update(
        (list) => list?.map((p) => (p.userId === person.userId ? { ...p, role } : p)) ?? null,
      );
    });
  }

  protected async remove(person: Person): Promise<void> {
    if (this.confirming() !== person.userId) {
      this.confirming.set(person.userId);
      return;
    }
    await this.change(async () => {
      await this.store.remove(person.userId);
      this.people.update((list) => list?.filter((p) => p.userId !== person.userId) ?? null);
    });
  }

  private async change(run: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      await run();
    } catch (error) {
      this.problem.set(
        error instanceof HouseholdError ? error.message : 'That change didn’t go through.',
      );
    } finally {
      this.busy.set(false);
      this.confirming.set(null);
    }
  }
}
