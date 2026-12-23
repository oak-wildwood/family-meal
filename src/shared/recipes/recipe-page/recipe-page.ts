import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { Logo } from '../../logo/logo';
import { SITE_ORIGIN } from '../../site-origin';
import { formatMinutes, groupLines, sourceHost, tagLabel } from '../display';
import { formatQuantity, isUrl } from '../recipe-json-ld';
import { Recipe } from '../recipe.model';
import { stepTimerMinutes } from '../step-timer';
import { asChoice, ScaleChoice, scaleParam, scaleRecipe } from '../scaling/scale-recipe';

/**
 * The recipe page. Renders from the same Recipe as the JSON-LD (set in the
 * resolver, never here) and is fully readable prerendered, with no JavaScript.
 * Ingredients show at base servings; the scaler and checkmarks are Oak's
 * practice shells and drop into the marked slots.
 *
 * Share hands the page's public URL to the phone's share sheet, which is how a
 * recipe gets to AnyList's import, and the only way to do it from the installed
 * app, which has no address bar.
 */
@Component({
  selector: 'app-recipe-page',
  imports: [RouterLink, Logo],
  templateUrl: './recipe-page.html',
  styleUrl: './recipe-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipePage {
  /** Bound from the route's `recipe` resolver via withComponentInputBinding. */
  readonly recipe = input.required<Recipe>();

  /**
   * How big to make it. 1 is the recipe as written, which is what the server renders and
   * the JSON-LD always uses. SLOT(Oak): the servings scaler two-way binds this
   * (`[(size)]`). The router binds inputs too: it sets this to undefined on navigation, or to
   * a string for `?size=`, so it is read through `choice`, which treats those as 1.
   */
  readonly size = model<ScaleChoice>(1);
  private readonly choice = computed(() => asChoice(this.size()));
  /** The recipe at that size: lines, step amounts, servings and notes. */
  protected readonly scaled = computed(() => scaleRecipe(this.recipe(), this.choice()));
  /** "4", or "2 1/2" at 2/3 of 4. */
  protected readonly servings = computed(() => formatQuantity(this.scaled().servings));
  /** Each step as text and amounts, so a changed amount can be marked. */
  protected readonly stepParts = computed(() =>
    this.scaled().steps.map((step) =>
      step.parts.map((p) =>
        typeof p === 'string'
          ? { text: p, changed: false }
          : { text: p.amount, changed: p.changed },
      ),
    ),
  );
  /** "?scale=2/3" for Start cooking, so cook mode opens at the same size. */
  protected readonly cookParams = computed(() => {
    const scale = scaleParam(this.choice());
    return scale ? { scale } : {};
  });

  private readonly origin = inject(SITE_ORIGIN);
  private copiedTimer?: ReturnType<typeof setTimeout>;

  /** The public URL, not the current one, so a preview or local build still shares the real page. */
  protected readonly shareUrl = computed(() => `${this.origin}/recipes/${this.recipe().slug}`);
  /** True for a moment after the link is copied, where there's no share sheet. */
  protected readonly copied = signal(false);
  /**
   * The sign-in, picked up only in the browser after the page renders: the server and the
   * CDN send everyone the same HTML, and the session lives in the browser.
   */
  private readonly auth = signal<AuthService | null>(null);
  /** Shows Edit (#28) to an admin (ADR 0007), following sign-out too. */
  protected readonly canEdit = computed(() => this.auth()?.role() === 'admin');

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
    const injector = inject(Injector);
    afterNextRender(() => {
      // Null where the app has no Supabase config (a story or a test): no sign-in, no Edit.
      const auth = safeAuth(injector);
      this.auth.set(auth);
      if (auth?.signedIn()) void auth.ensureRole();
    });
  }

  protected async share(): Promise<void> {
    const url = this.shareUrl();
    if (navigator.share) {
      try {
        // Title and URL only: some share targets fold extra text into the URL field.
        await navigator.share({ title: this.recipe().name, url });
      } catch {
        // Closing the share sheet rejects too; nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return;
    }
    this.copied.set(true);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
  }

  protected readonly groups = computed(() =>
    groupLines(this.scaled().ingredients, (s) => s.line.group),
  );

  // The template splits each line the way formatIngredient orders it (quantity,
  // unit, item) so the quantity can be bold; the JSON-LD still uses formatIngredient.
  protected readonly formatMinutes = formatMinutes;
  protected readonly stepTimerMinutes = stepTimerMinutes;
  protected readonly tagLabel = tagLabel;
  protected readonly sourceHost = sourceHost;
  protected readonly isUrl = isUrl;
}

/**
 * The sign-in service, or null where it can't be made: no Supabase config, or no HttpClient
 * (NG0201), as in a component test. Any other error is a real one and is thrown.
 */
function safeAuth(injector: Injector): AuthService | null {
  try {
    return injector.get(AuthService);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('No Supabase config') || message.includes('NG0201')) return null;
    throw error;
  }
}
