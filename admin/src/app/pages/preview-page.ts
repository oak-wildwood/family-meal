import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { progressOf } from '@shared/drafts/draft-progress';
import { draftToRecipe } from '../drafts/draft-recipe';
import { DraftStore, PublishError, slugify } from '../drafts/draft-store';
import { Draft } from '@shared/drafts/draft.model';
import { DraftPreview } from '../import/preview/draft-preview';
import { PublishSheet, SlugTaken } from '../import/publish/publish-sheet';
import { Published } from '../import/publish/published';
import { SUPABASE_CONFIG } from '@shared/supabase-config';

/** How long typing pauses before the slug is checked. */
const CHECK_MS = 300;

/**
 * `/admin/drafts/:id/preview`: the draft as its public page, then Publish (#68). The sheet
 * checks the slug as the owner types; `publish_draft` checks everything again and writes
 * the recipe. After that the draft is done, and this page says where it went.
 */
@Component({
  selector: 'app-preview-page',
  imports: [DraftPreview, PublishSheet, Published],
  template: `
    @if (problem(); as message) {
      <p class="notice" role="alert">{{ message }}</p>
    }
    @if (published(); as slug) {
      <app-published [name]="draft()?.content?.name ?? ''" [slug]="slug" />
    } @else if (recipe(); as r) {
      <app-draft-preview
        [recipe]="r"
        [canPublish]="canPublish()"
        [blockedReason]="progress()?.blockedReason ?? null"
        (edit)="edit()"
        (publish)="openSheet()"
      />
      @if (sheetSlug(); as slug) {
        <app-publish-sheet
          [slug]="slug"
          [taken]="taken()"
          (slugChange)="check($event)"
          (publish)="publish($event)"
          (dismiss)="sheetSlug.set(null)"
        />
      }
    } @else if (!problem()) {
      <p class="loading" role="status">Loading the draft…</p>
    }
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreviewPage implements OnInit {
  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);
  private readonly config = inject(SUPABASE_CONFIG);

  /** The draft id, from the route. */
  readonly id = input.required<string>();
  /** `?publish=1`: Publish was tapped on the review, so open with the publish sheet up. */
  readonly publish_ = input<string | undefined>(undefined, { alias: 'publish' });

  protected readonly draft = signal<Draft | null>(null);
  protected readonly problem = signal<string | null>(null);
  /** The slug the sheet opened with, while it is open. */
  protected readonly sheetSlug = signal<string | null>(null);
  protected readonly taken = signal<SlugTaken | null>(null);
  /** Set once the recipe is public. */
  protected readonly published = signal<string | null>(null);

  protected readonly recipe = computed(() => {
    const d = this.draft();
    return d ? draftToRecipe(d, d.editsSlug ?? slugify(d.content.name), this.config.url) : null;
  });
  protected readonly progress = computed(() => {
    const d = this.draft();
    return d ? progressOf(d) : null;
  });
  protected readonly canPublish = computed(() => !!this.progress()?.canPublish);

  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped per check, so an older answer can't overwrite a newer one. */
  private checks = 0;

  ngOnInit(): void {
    void this.load();
  }

  protected edit(): void {
    void this.router.navigate(['/admin/drafts', this.id()]);
  }

  protected openSheet(): void {
    const d = this.draft();
    if (!d || !this.canPublish()) return;
    // An edit keeps its recipe's link, so there is no link to choose: publish straight away.
    if (d.editsSlug) {
      void this.publish(d.editsSlug);
      return;
    }
    const slug = slugify(d.content.name) || 'recipe';
    this.taken.set(null);
    this.problem.set(null);
    this.sheetSlug.set(slug);
    this.check(slug);
  }

  protected check(slug: string): void {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.taken.set(null);
    const n = ++this.checks;
    this.checkTimer = setTimeout(() => void this.checkNow(slug, n), CHECK_MS);
  }

  protected async publish(slug: string): Promise<void> {
    this.problem.set(null);
    try {
      this.published.set(await this.store.publish(this.id(), slug, this.draft()?.content));
      this.sheetSlug.set(null);
    } catch (error) {
      if (error instanceof PublishError && error.reason === 'slug_taken') {
        await this.checkNow(slug, ++this.checks);
        return;
      }
      if (error instanceof PublishError && error.reason === 'already_published') {
        this.sheetSlug.set(null);
        await this.load();
        return;
      }
      // The sheet is modal, so close it for the message to be read.
      this.sheetSlug.set(null);
      this.problem.set(
        error instanceof PublishError ? error.message : 'Publishing failed. Try again in a minute.',
      );
    }
  }

  private async checkNow(slug: string, n: number): Promise<void> {
    try {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || (await this.store.slugAvailable(slug))) return;
      const [recipe, suggestion] = await Promise.all([
        this.store.recipeBySlug(slug),
        this.store.freeSlug(slug),
      ]);
      if (n === this.checks && suggestion) {
        this.taken.set({ by: recipe?.name ?? 'another recipe', suggestion });
      }
    } catch {
      // A failed check leaves Publish on; publish_draft refuses a taken slug anyway.
    }
  }

  private async load(): Promise<void> {
    try {
      const d = await this.store.get(this.id());
      if (!d) {
        await this.router.navigateByUrl('/admin/recipes', { replaceUrl: true });
        return;
      }
      this.draft.set(d);
      if (d.publishedSlug) this.published.set(d.publishedSlug);
      else if (this.publish_()) this.openSheet();
    } catch {
      this.problem.set("The draft couldn't load. Check your connection and reload.");
    }
  }
}
