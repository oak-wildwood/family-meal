# Import and refine a recipe: design handoff

The design for #61, exported from the Claude Design canvas. `BRIEF.md` is the brief it answers.

## Boards

Each board shows every state of its screen at 360px wide, light row above dark row.

| File | Screens |
| --- | --- |
| `artboards/Main.dc.html` | Import: arriving (shared link, nothing shared), importing, no recipe on the page, blocked or didn't load, already a Family Meal recipe, already imported (draft, published), paste recipe text |
| `artboards/Draft-review.dc.html` | Draft review: summary, ingredients, change-a-match sheet, steps, details (gaps and fixed facts), ready to publish |
| `artboards/Components.dc.html` | Field kinds, copied vs. rewritten step, ingredient line, progress summary, Publish disabled and enabled |
| `artboards/Preview-publish.dc.html` | Preview, publish confirmation, slug already taken, published |
| `artboards/Drafts.dc.html` | Drafts list (`/admin`), empty state, deleted with undo |

## Styles

`fm.css` holds everything the boards use:

- **Tokens and primitives** are copied from `src/styles.css` (`.chip`, `.btn`, `.check`, `.num`, `.stepper` …). Don't copy them back; they're already there.
- **"New for import"** is the proposed addition: `.rewrite`, `.original`, `.ing-row`, `.summary`, `.pill-*`, `.sheet`, `.toast`, `.marker` and friends. They use only the existing custom properties.
- `.fm-light` / `.fm-dark` and the "Canvas scaffolding" block exist only so both themes render side by side on the canvas. In the app, theme comes from `:root` as it does today.
- The element resets are wrapped in `:where()` so `.btn-primary` keeps `--on-accent` text. Watch for that specificity trap when moving these styles into components.

## Reading the boards

The `.dc.html` files need the canvas runtime (`support.js`), and they link the stylesheet by its canvas URL (`/_blob/…`), so they won't render when opened from the repo. Treat them as reference markup: structure, classes, copy and ARIA. `canvas.json` is the board layout on the canvas.

Recipe names, sources and dates in the boards are invented examples.
