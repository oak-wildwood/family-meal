import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { photoUrl } from '@shared/recipes/recipe-store';
import { SUPABASE_CONFIG } from '@shared/supabase-config';
import { PhotoFileError, preparePhoto } from '../drafts/photo-file';
import { progressOf } from '@shared/drafts/draft-progress';
import { Autosave, DraftStore } from '../drafts/draft-store';
import { Draft, DraftContent } from '@shared/drafts/draft.model';
import { DraftReview, DraftSection } from '../import/draft-review/draft-review';
import { PantryName } from '../import/draft-review/ingredient-sheet';

/** What the small text sheet is asking for. */
type Ask = { kind: 'tag' } | { kind: 'group'; group: string };

const SECTIONS: readonly DraftSection[] = ['top', 'ingredients', 'steps', 'details'];

/**
 * `/admin/drafts/:id`: draft review (#68). Every edit saves itself a moment after the owner
 * stops typing (Autosave); Preview and Publish wait for the newest edit to be stored first.
 * The review screen is the import folder's; this page loads, saves and routes.
 */
@Component({
  selector: 'app-draft-page',
  imports: [DraftReview],
  template: `
    @if (problem(); as message) {
      <p class="notice" role="alert">{{ message }}</p>
    }
    @if (draft(); as d) {
      <app-draft-review
        [draft]="d"
        [progress]="progress()!"
        [saving]="saving()"
        [section]="opening()"
        [pantryNames]="pantryNames()"
        [knownTags]="knownTags()"
        (contentChange)="edit($event)"
        (preview)="leave(false)"
        (publish)="leave(true)"
        (addTag)="ask.set({ kind: 'tag' })"
        [photoUrl]="photoUrl()"
        [photoBusy]="photoBusy()"
        (addPhoto)="photoPicker.click()"
        (removePhoto)="setPhoto(null)"
        (renameGroup)="ask.set({ kind: 'group', group: $event })"
      />
    } @else if (!problem()) {
      <p class="loading" role="status">Loading the draft…</p>
    }
    <input
      #photoPicker
      type="file"
      accept="image/jpeg,image/png,image/webp,image/*"
      hidden
      (change)="addPhoto(photoPicker)"
    />
    <dialog #sheet class="menu" aria-labelledby="ask-title" (close)="ask.set(null)">
      @if (ask(); as a) {
        <form (submit)="$event.preventDefault(); answer(a, field.value)">
          <h2 id="ask-title" class="h">
            {{ a.kind === 'tag' ? 'Add a tag' : 'Rename the heading' }}
          </h2>
          <input
            #field
            class="input"
            [attr.aria-label]="a.kind === 'tag' ? 'Tag' : 'Heading'"
            [value]="a.kind === 'group' ? a.group : ''"
            autocomplete="off"
            enterkeyhint="done"
          />
          <button type="submit" class="btn btn-primary">
            {{ a.kind === 'tag' ? 'Add tag' : 'Rename' }}
          </button>
          <button type="button" class="btn btn-ghost" (click)="ask.set(null)">Cancel</button>
        </form>
      }
    </dialog>
  `,
  styleUrl: './admin.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftPage implements OnInit {
  private readonly store = inject(DraftStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly config = inject(SUPABASE_CONFIG);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  /** The draft id, from the route. */
  readonly id = input.required<string>();
  /** `?section=steps` opens the review at that part. */
  readonly section = input<string>();

  protected readonly draft = signal<Draft | null>(null);
  protected readonly progress = computed(() => {
    const d = this.draft();
    return d ? progressOf(d) : null;
  });
  protected readonly problem = signal<string | null>(null);
  protected readonly pantryNames = signal<PantryName[]>([]);
  protected readonly knownTags = signal<string[]>([]);
  protected readonly ask = signal<Ask | null>(null);
  protected readonly photoBusy = signal(false);
  protected readonly photoUrl = computed(() => {
    const path = this.draft()?.content.imagePath;
    return path ? photoUrl(this.config.url, path) : null;
  });
  protected readonly opening = computed(() => {
    const s = this.section() as DraftSection | undefined;
    return s && SECTIONS.includes(s) ? s : 'top';
  });

  /** Made once the route's id is known. */
  private readonly autosave = signal<Autosave | null>(null);
  protected readonly saving = computed(() => {
    const state = this.autosave()?.state();
    return state === 'saving' || state === 'unsaved';
  });

  constructor() {
    effect(() => {
      const dialog = this.sheet().nativeElement;
      const want = this.ask() !== null;
      if (want && !dialog.open) dialog.showModal();
      if (!want && dialog.open) dialog.close();
    });
    effect(() => {
      const state = this.autosave()?.state();
      if (state === 'error')
        this.problem.set('Your last change isn’t saved yet. It saves again with your next edit.');
      if (state === 'saved' && this.saveFailed) this.problem.set(null);
      this.saveFailed = state === 'error';
    });
  }

  private saveFailed = false;
  /** The message the last failed photo left, so a later success clears only that. */
  private photoProblem: string | null = null;

  ngOnInit(): void {
    this.autosave.set(new Autosave(this.store, this.id()).bindTo(this.destroyRef));
    void this.load();
  }

  protected edit(content: DraftContent): void {
    this.draft.update((d) => (d ? { ...d, content } : d));
    this.autosave()?.queue(content);
  }

  /** Preview, or Publish (the preview with its publish sheet open), once the edit is saved. */
  protected async leave(publish: boolean): Promise<void> {
    try {
      await this.autosave()?.flush();
    } catch {
      this.problem.set('Your last change couldn’t be saved. Check your connection and try again.');
      return;
    }
    await this.router.navigate(['/admin/drafts', this.id(), 'preview'], {
      ...(publish && { queryParams: { publish: 1 } }),
    });
  }

  /** The owner picked a photo: shrink it, store it, and point the draft at it. */
  protected async addPhoto(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    this.photoBusy.set(true);
    try {
      const path = await this.store.uploadPhoto(await preparePhoto(file));
      this.setPhoto(path);
      // Only the photo's own problem: a save error showing meanwhile still holds.
      if (this.problem() === this.photoProblem) this.problem.set(null);
      this.photoProblem = null;
    } catch (e) {
      this.photoProblem =
        e instanceof PhotoFileError
          ? e.message
          : 'The photo couldn’t be added. Check your connection and try again.';
      this.problem.set(this.photoProblem);
    } finally {
      this.photoBusy.set(false);
    }
  }

  protected setPhoto(imagePath: string | null): void {
    const d = this.draft();
    if (d) this.edit({ ...d.content, imagePath });
  }

  protected answer(ask: Ask, raw: string): void {
    const value = raw.trim();
    const d = this.draft();
    this.ask.set(null);
    if (!value || !d) return;
    const content = d.content;
    if (ask.kind === 'tag') {
      const tag = value.toLowerCase();
      if (!content.tags.includes(tag)) this.edit({ ...content, tags: [...content.tags, tag] });
      return;
    }
    this.edit({
      ...content,
      ingredients: content.ingredients.map((line) =>
        (line.group?.trim() || null) === ask.group ? { ...line, group: value } : line,
      ),
    });
  }

  private async load(): Promise<void> {
    try {
      const d = await this.store.get(this.id());
      if (!d) {
        await this.router.navigateByUrl('/admin/recipes', { replaceUrl: true });
        return;
      }
      if (d.publishedSlug) {
        await this.router.navigate(['/admin/drafts', d.id, 'preview'], { replaceUrl: true });
        return;
      }
      this.draft.set(d);
    } catch {
      this.problem.set("The draft couldn't load. Check your connection and reload.");
      return;
    }
    // Suggestions only: the review works without them.
    this.store.pantryNames().then(
      (names) => this.pantryNames.set(names),
      () => undefined,
    );
    this.store.knownTags().then(
      (tags) => this.knownTags.set(tags),
      () => undefined,
    );
  }
}
