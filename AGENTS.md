# Agent instructions

Instructions for AI coding agents working in this repository. Humans should read the README.

## What this project is, and why it constrains you

Family Meal is a household recipe collection that is growing into a meal planner: households
with roles, a pantry and leftovers-aware meal planning are the direction (ADR 0007, #29), with grocery
lists possibly after that. The goal is to replace AnyList for meal planning, not to feed it. Treat
those features as planned, not built.

Until that lands, AnyList compatibility is a constraint every recipe page must keep: AnyList
fetches the URL server-side, does not run JavaScript, and reads the schema.org `Recipe` JSON-LD
from the HTML it receives. A spike (issue #1) confirmed JSON-LD in the served HTML imports, and
JSON-LD added by client-side JavaScript does not. So the JSON-LD block in the server-rendered
HTML must stay correct. A change can look right in the browser, pass every test, and still break
the import, which is why the check that matters runs against the HTML the SSR server sends (see
"Working in this repo").

It is also a modern-Angular practice project. Oak writes the feature logic; agents scaffold,
wire, explain and review.

## Hard rules

- **This repo is public, and so is its entire history.** A secret, email or personal detail
  that is committed and then deleted is still published, and a pushed PR cannot be deleted
  without GitHub Support. Before any commit, push or PR, check what the change reveals.
- **Nothing personal in commits, fixtures, recipes, issues or PR text.** Fixtures use invented
  data. If in doubt, ask Oak before pushing; afterward is too late.
- **No `/Users/` paths, account names, tokens or real email addresses** in any file or commit
  message. Commits use the GitHub noreply identity; a real address in a commit is public
  forever.
- **Recipes are published content: a recipe file carries only the recipe.** Name, neutral
  description, ingredients, steps, yield, times and neutral tags. Recipes may start from private
  notes; none of that context (why it was chosen, who it is for, anything about the household)
  belongs in the file, the tags or the commit message. Each recipe is a public page under Oak's name.
- **Never copy another site's recipe text verbatim.** When you write a recipe, write the
  description and steps in your own words and link the source in `isBasedOn` when there is
  one; a copied recipe on a public site invites a takedown. The import flow is Oak's own
  choice: since 2026-11-30 it lets him publish a source's words (credited in `isBasedOn`) and
  only marks them as copied. Don't add the rewrite gate back unless he asks.
- **JSON-LD must be in the HTML the server sends: set it in the route resolver, never only on
  the client.** Recipe routes render on the server (`RenderMode.Server`, ADR 0002); never move
  them to `RenderMode.Client`. AnyList doesn't run JavaScript, so the import fails silently and
  nothing in the browser shows it.
- **Keep the site noindex** (`<meta name="robots">` and the `X-Robots-Tag` header) until Oak
  decides otherwise. Don't replace it with a `robots.txt` Disallow: a crawler blocked by
  robots.txt never sees the noindex.
- **Don't write the feature logic in the practice shells** (`servings-scaler`,
  `ingredient-checklist`). Oak writes those to practice; a finished implementation defeats the
  point. Give hints, reviews and fixes to plumbing and setup. Their markup and styles are ready:
  the classes (`.stepper`, `.check`, `.box`, `.num`, `aria-pressed` states) live in
  `src/styles.css`, and `recipe-page.html` marks the `SLOT(Oak)` each one replaces. Home
  (`recipe-list`) and cook mode (`cook-mode`) are not practice shells; agents may change them.
- **Start Claude runs only when Oak asks.** Each one spends Oak's Claude usage, so never start
  one unprompted. When asked: comment `@flytrap` on a PR for a Flytrap review, then report its
  findings to Oak; comment `@claude` on an issue or PR to hand it work; or add the `claude-task`
  label to an issue to queue it for the nightly run. **One standing exception:** a Factory Run
  (`docs/factory/master-prompt.md`), which Oak starts himself, may comment `@flytrap` on its own
  `factory/…` pull requests, at most twice per PR, and squash-merge them when every gate passes.
  The authorization covers that Foreman session only, not ordinary sessions or the Actions Claude.
  **A second one:** the nightly hill climb (`docs/hill-climb/nightly.md`), which Oak scheduled,
  may comment `@flytrap` on its own `hill/…` pull requests, at most twice per PR, and
  squash-merge them when every gate passes. That authorization covers the scheduled hill-climb
  session only.
- **Never edit `.github/workflows/`.** Workflow changes happen in local sessions with Oak; the
  shared workflows live in `oak-wildwood/gh-repo-init`.

## Invariants that are easy to break by accident

- **JSON-LD is set in the route resolver, before the route activates.** That is what puts it
  in the server-rendered HTML. Moving it into `effect()`, `afterNextRender()`, `@defer` or any
  browser-only path removes it from the served page while the browser still shows it.
- **One `Recipe` object renders both the visible page and the JSON-LD** (via `toJsonLd`).
  Never hand-write a second copy of ingredients or steps; the two drift, and AnyList imports
  the JSON-LD one.
- **Durations are ISO 8601** (`PT15M`, `PT1H30M`). That is the only format the spike verified.
- **`recipeIngredient` is one string per ingredient line, quantity first** ("1 1/2 cups brown
  lentils, rinsed"). AnyList parses quantity and unit from each string; don't split or merge lines.
- **`recipeInstructions` is an ordered array of `HowToStep` objects**, one per step.
- **Step text can hold scaling amounts in braces** (`{butter*1/2}`, `{~1 cup}`; see
  `src/shared/recipes/scaling/`). Show a step through `stepText` or `scaleRecipe`, never `step.text`
  as is, or the braces reach the page and the JSON-LD.
- **`<` is escaped as `\u003c` when serializing JSON-LD.** A `</script>` in recipe text would
  otherwise end the script element early. Angular templates strip `<script>`, so JSON-LD goes
  through `JsonLdService` only.
- **`image` is an absolute `https://` URL** built from `SITE_ORIGIN`; an importer fetching
  server-side has nothing to resolve a relative URL against.
- **Every recipe file is listed in `public/recipes/index.json`.** Pages render from the database,
  and the recipe files feed `supabase/seed.sql`; the manifest must match them. Don't edit it by hand:
  `npm run recipe:index` regenerates it from the recipe files, and a spec checks the match.
- **Design tokens live in `src/styles.css`** (from the Claude Design canvas). Use the custom
  properties, never raw hex in a component; light and dark follow `prefers-color-scheme`.
- **The service worker is hand-written (`public/sw.js`); don't swap in `@angular/service-worker`.**
  Angular's worker answers every navigation with the cached `index.html`, so a recipe page
  would get another page's HTML, and that breaks hydration on recipe pages. Pages are
  network-first with an offline copy. Bump `VERSION` in `sw.js` when the caching scheme changes,
  so old caches are dropped. The worker only registers in production builds, not under `ng serve`.
- **Icons come from SVG sources.** Edit `scripts/icons/*.svg` (from the canvas's Logo board),
  then `npm run icons`. Never hand-edit the PNGs in `public/icons/`.
- **Phone first.** Every screen must work at 360px wide with no horizontal scroll, 44px touch
  targets, inputs at 16px or larger (iOS zooms otherwise) and `env(safe-area-inset-*)` padding.
- **Shared code lives in `src/shared/`, imported as `@shared/*`** (ADR 0008). It never imports
  from either app; `src/shared/boundaries.spec.ts` checks that.
- **Slugs are permanent once deployed.** The URL may already be shared or saved in AnyList.

## The Factory

The backend epic (#39) is built by a Factory Run: a local Foreman session that takes eligible
`claude-task` issues, hands each to a Worker, and merges through CI (`check`, `secrets`,
`conventional`) and a Flytrap review. Its prompt is `docs/factory/master-prompt.md`; its
permissions live outside the repo. It files `human-task`, `angular-practice` and `fyi` issues for
Oak instead of asking him anything. If you are a Worker, your brief is the source of truth; this
file's hard rules still apply.

Before opening a PR, `npm run verify` runs the unit tests, the build and the JSON-LD check on
every recipe page.

## The nightly hill climb

A scheduled cloud session raises how closely the import and refine screens (#61) match their
design boards, one kept change at a time, and lands each night's work as one PR. Its prompt is
`docs/hill-climb/nightly.md`. `node scripts/hill/score.mjs` scores the Storybook stories against
the boards in `docs/design/import-refine/`, and `node scripts/hill/guard.mjs` keeps it inside
`admin/src/app/import/`. Neither script, nor the boards, may be changed by the climb itself.

## Working in this repo

Check the product, not the browser:

    npx ng build && npm run recipe:check:all

That starts the built SSR server and checks the JSON-LD in the raw HTML of every recipe page
(`npm run recipe:check -- <slug>` for one). Add `-- --local` to read from the local Supabase stack.

The spike pages on the `gh-pages` branch stay until issue #1 is closed. Don't touch that branch.

### Two apps (ADR 0008)

The public recipe site is the SSR app in `src/app/`. The household app (drafts, import,
editing, the household, the plan, the pantry and groceries) is a client-only app in
`admin/src/app/`, built into the site's output at `/admin/` and served from the same origin.
`npm start` serves the site; `npm run start:admin` serves the household app on port 4300 and
proxies `/api` to the site's dev server. `npm run build` builds both. A link between the two
apps is a full page load (`href`, or the admin app's `leaveApp` fallback route), never a router
navigation. Each app has its own manifest and service worker; the share target is the admin
app's.

### Storybook

Every screen and its states get stories (`*.stories.ts` next to the component), so a design
variant can be checked at 360px, light and dark, without clicking through the app. Stories use
the invented recipes in `src/storybook/fixtures.ts` (Chromatic publishes them, so the fixture
rule applies) and never reach the network: `src/storybook/http.ts` answers requests. Run
`npm run storybook`; `npm run build-storybook` is what CI builds. Chromatic snapshots each
story in the modes in `.storybook/preview.ts` (phone, light and dark); every extra mode
multiplies the snapshot count against the free plan's monthly cap. Chromatic runs only on pushes
to `main` and on PRs labeled `chromatic`: add the label once a PR with visual changes is ready
for review (after Flytrap fixes, not before), since every push to a labeled PR spends snapshots.

### Spelling

Write American English everywhere: code, comments, docs, commit messages and PR text. That means
behavior, authorization, optimize, judgment and defense, not behaviour, authorisation, optimise,
judgement or defence.

### PR titles become commit messages

This repo squash-merges, and the squashed commit takes the **PR title** as its subject with an
empty body. So the PR title is not a label on a discussion — it is the permanent record of the
change in `git log`, and it is the only part that survives the merge.

Write it as a conventional commit: `type: imperative summary`, lowercase after the colon, no
trailing period, under about 70 characters.

```
feat: add CSV export to the reports page
fix: stop the date filter dropping the last day of the range
test: add coverage for the retry path
docs: record why we hand-roll the parser
ci: run the formatter check on pull requests
refactor: extract the pagination hook
chore: bump the linter to 10.2
```

Use `feat` and `fix` for changes a user would notice, and `refactor` for ones they wouldn't.
`test`, `docs`, `ci` and `chore` cover the rest. When a change spans several types, name the one
that carries the point of the PR rather than the one touching the most files.

Individual commits on the branch don't survive the squash, so they're for the reviewer rather than
for history. Use them to separate things worth reviewing apart — a mechanical reformat from a
behavioral change, say — and don't agonize over their wording.
