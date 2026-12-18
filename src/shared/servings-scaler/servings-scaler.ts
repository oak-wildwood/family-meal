import { Component } from '@angular/core';

/**
 * EXERCISE: servings scaler (signals: input, model, computed).
 *
 * The math is done: `scaleRecipe` in recipes/scaling/scale-recipe.ts scales the lines,
 * the amounts in the steps and the servings, and says what changed. This exercise is the
 * signals wiring around it (Oak, 2026-12-17).
 *
 * TODO(Oak):
 * - Take the recipe as an `input()`.
 * - Hold the chosen size in a `model()` (a `ScaleChoice`: a factor, or `{ quarts }` for a
 *   pressure-cooker recipe), so the page can two-way bind it and scale its steps too.
 * - Offer `SCALE_PRESETS` (1/2 to 4x), and `POT_SIZES` when `recipe.vessel` is a pressure
 *   cooker; show the scaled servings from a `computed()` over `scaleRecipe`.
 * - Only the visible page scales. The JSON-LD always uses the recipe as written.
 * - Markup and styles are ready: the `.stepper` classes in src/styles.css match the
 *   canvas, and recipe-page.html marks the SLOT(Oak) this replaces.
 */
@Component({
  selector: 'app-servings-scaler',
  imports: [],
  templateUrl: './servings-scaler.html',
  styleUrl: './servings-scaler.css',
})
export class ServingsScaler {}
