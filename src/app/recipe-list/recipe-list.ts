import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth/auth.service';
import { Logo } from '@shared/logo/logo';
import { formatMinutes, tagLabel } from '@shared/recipes/display';
import { RecipeSummaryRow, RecipeStore } from '@shared/recipes/recipe-store';
import { RecipeSummary } from '@shared/recipes/recipe.model';

/**
 * Home: every recipe, with search and a tag filter. Server-rendered with the full
 * list from the database (httpResource holds the render until it loads), so it
 * works before hydration; search is client-only on top.
 */
@Component({
  selector: 'app-recipe-list',
  imports: [RouterLink, Logo],
  templateUrl: './recipe-list.html',
  styleUrl: './recipe-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeList {
  private readonly router = inject(Router);

  /** `?tag=soup`, bound by withComponentInputBinding. Tag chips are links, so the filter is in the URL. */
  readonly tag = input<string>();

  private readonly store = inject(RecipeStore);
  private readonly auth = inject(AuthService);

  /** Set after the first render in the browser, so hydration matches the server's HTML. */
  private readonly hydrated = signal(false);

  /**
   * Whether to show the Add recipe button: to an admin (ADR 0007). The server has no
   * session, so it renders without the button; it appears once hydrated and the role is
   * known, and goes away if the session ends.
   */
  protected readonly owner = computed(() => this.hydrated() && this.auth.role() === 'admin');

  constructor() {
    afterNextRender(() => {
      this.hydrated.set(true);
      if (this.auth.signedIn()) void this.auth.ensureRole();
    });
  }

  protected readonly recipes = httpResource<RecipeSummary[]>(() => this.store.listRequest(), {
    defaultValue: [],
    parse: (rows) => this.store.toSummaries(rows as RecipeSummaryRow[]),
  });
  protected readonly query = signal('');

  /** How many recipes carry each tag; the desktop Browse column shows the counts. */
  protected readonly tagCounts = computed(() => {
    const counts = new Map<string, number>();
    // value() throws while the resource is in an error state, and this runs before the
    // template's error branch, so read it only once a list has arrived.
    for (const r of this.recipes.hasValue() ? this.recipes.value() : []) {
      for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return counts;
  });

  /** Every tag in use, most-used first, then alphabetical. */
  protected readonly tags = computed(() =>
    [...this.tagCounts()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t),
  );

  /** The URL's tag, or null when it names a tag no recipe has. */
  protected readonly selectedTag = computed(() => {
    const t = this.tag();
    return t && this.tags().includes(t) ? t : null;
  });

  protected readonly visible = computed(() => {
    const tag = this.selectedTag();
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return this.recipes
      .value()
      .filter((r) => !tag || r.tags.includes(tag))
      .filter((r) => {
        const haystack = [r.name, ...r.tags, ...r.ingredients].join(' ').toLowerCase();
        return words.every((w) => haystack.includes(w));
      });
  });

  protected readonly countLabel = computed(() => {
    const n = this.visible().length;
    return n === 1 ? '1 recipe' : `${n} recipes`;
  });

  protected readonly formatMinutes = formatMinutes;
  protected readonly tagLabel = tagLabel;

  protected clear(): void {
    this.query.set('');
    void this.router.navigate(['/']);
  }
}
