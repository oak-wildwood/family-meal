import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { DraftStore } from '../drafts/draft-store';

/**
 * `/admin/recipes/:slug/edit`: opens a published recipe for editing (#28). It asks the
 * database for a draft of the recipe (or the edit already open for it) and goes straight to
 * that draft, where the review screens work as they do for an import. Publishing the draft
 * rewrites the recipe in place, at the same link.
 */
@Component({
  selector: 'app-edit-recipe-page',
  imports: [RouterLink],
  template: `
    @if (problem(); as message) {
      <p class="notice" role="alert">{{ message }}</p>
      <p class="loading"><a [routerLink]="['/recipes', slug()]">Back to the recipe</a></p>
    } @else {
      <p class="loading" role="status">Opening the recipe…</p>
    }
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditRecipePage implements OnInit {
  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);

  /** The recipe's slug, from the route. */
  readonly slug = input.required<string>();

  protected readonly problem = signal<string | null>(null);

  ngOnInit(): void {
    void this.open();
  }

  private async open(): Promise<void> {
    try {
      const id = await this.store.editRecipe(this.slug());
      await this.router.navigate(['/admin/drafts', id], { replaceUrl: true });
    } catch (error) {
      this.problem.set(editProblem(error));
    }
  }
}

/** What to say when the recipe can't be opened for editing. */
export function editProblem(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const hint = error.error?.hint as string | undefined;
    if (hint === 'recipe_not_found') return 'There’s no recipe at that link.';
    if (hint === 'not_admin' || hint === 'not_owner') return 'Only an admin can edit recipes.';
    if (error.status === 0) return 'You’re offline. Edit the recipe when you’re connected.';
  }
  return 'The recipe couldn’t be opened for editing. Try again in a minute.';
}
