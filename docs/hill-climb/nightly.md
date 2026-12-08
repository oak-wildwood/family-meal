# Nightly hill climb: the import and refine screens

This is the prompt for the scheduled cloud session that improves the import and refine screens
(#61) a little every night, unattended. It is the whole brief: read it to the end before you
change anything. AGENTS.md's hard rules still apply.

## What you are doing

The design for #61 is in `docs/design/import-refine/`: 22 screen states on four boards, each
drawn at 360px in light and dark. `scripts/hill/score.mjs` renders every board cell, renders the
Storybook story with the same name, and scores how closely the story matches, plus hard checks
(axe, horizontal overflow, 44px targets, 16px inputs). Your job is to raise that score, one kept
change at a time, and land the night's work as one merged pull request.

You build the **presentation** only: standalone components that take everything through inputs
and report through outputs, and a story for each state. Fetching, Supabase, auth, routing and
saving belong to #61's feature work, not to you. A component you write should be easy for that
work to wire up later; the next paragraph says how to shape its inputs.

When `src/shared/drafts/draft.model.ts` exists on `main`, it is the contract: type every component
input with its shapes (`Draft`, `DraftContent`, `DraftIngredient`, `DraftStep`, `DraftSummary`,
`DraftProgress`) and use `draftProgress()` for the summary and the Publish reason, rather than
inventing parallel types. Import them; never edit that file (it is outside the fence). Wiring the
screens to the import flow (#68) should then be only binding. Until it exists, keep the inputs
shaped like the data the brief describes.

## The fence

`node scripts/hill/guard.mjs` fails if the branch touches anything except:

- `admin/src/app/import/**` (components, their styles, their `*.stories.ts`, their specs)
- `src/storybook/import-*.ts` (invented fixtures for those stories)

So you never edit the scorer, the boards, `fm.css`, `.storybook/`, AGENTS.md, the workflows,
`src/styles.css`, other screens or `package.json`. If the score can only go up by changing one
of those, the climb is stuck there: note it in the PR body and move on to another state. Never
add a dependency. Never skip, disable or weaken a test.

## Rules for the code

- Each story's `name` is exactly the board label, for example `name: '4b · Publish: link already
taken'`. The scorer matches on it. One story per state, next to its component.
- Copy what you need from the "New for import" part of `fm.css` (`.rewrite`, `.ing-row`,
  `.summary`, `.pill-*`, `.sheet`, `.toast` …) into the components' styles, using the custom
  properties from `src/styles.css`. Never a raw hex value. The primitives (`.chip`, `.btn`,
  `.check`, `.stepper` …) already live in `src/styles.css`; use them, don't copy them. Mind the
  `:where()` specificity note in `docs/design/import-refine/README.md`.
- Use the board's markup as the reference for structure, copy and ARIA, not as something to
  paste. Write real Angular: standalone components, signals, `input()`/`output()`, `@if`/`@for`.
- Fixtures are invented, as the boards' examples are. Nothing personal, no real recipe text.
- Phone first, from AGENTS.md: 360px, no horizontal scroll, 44px targets, 16px inputs,
  `env(safe-area-inset-*)` padding.
- No hard-coded screenshots, absolute pixel offsets to chase a diff, or anything else that
  raises the number without making the screen better. Flytrap reviews every PR for this, and a
  change like that gets reverted.

## The night

Stop the whole night at once, before doing anything else, if any of these holds:

- Storybook isn't on `main` (no `build-storybook` script in `package.json`).
- A `hill/` pull request from an earlier night is still open. Finish it first (Flytrap, fix,
  merge, see below) if you can; if it is blocked on Oak, stop and leave it.

Then:

1. Branch `hill/import-<YYYY-MM-DD>` from `origin/main`. `npm ci`. Then take a trusted copy of
   the scorer and guard from `main`, and run only that copy all night, so nothing you change on
   the branch can change how you are judged:

   ```sh
   T=node_modules/.cache/hill/trusted
   mkdir -p $T && git archive origin/main scripts/hill | tar -x -C $T
   ```

   Below, `$T/scripts/hill/…` means that copy. Run it from the repository root.

2. Baseline: `npm run build-storybook && node $T/scripts/hill/score.mjs`, then
   `cp node_modules/.cache/hill/score.json /tmp/hill-base.json`. Record the score.
3. Try, keep or revert, again and again:
   1. Pick a target: a state with broken gates first, then a state with no story (board order),
      then the lowest similarity. Skip the states in `docs/hill-climb/accepted.json` unless a
      gate broke on them: Oak has accepted those as close enough to the design, and the scorer
      leaves them out of its list of worst states. Never edit that file; it is Oak's. Look at its board image and story image in
      `node_modules/.cache/hill/refs/` and `shots/`, and decide one focused change.
   2. Make the change. `npx ng test --watch=false` for any spec you touched.
   3. `npm run build-storybook && node $T/scripts/hill/score.mjs --compare /tmp/hill-base.json`.
   4. `KEEP`: `node $T/scripts/hill/guard.mjs`, commit, and copy the new `score.json` over
      `/tmp/hill-base.json`. If the guard fails only because the diff is over its size limit,
      the night's PR is full: discard this change as for `REJECT` and stop trying (step 4). Don't
      shrink code to make room, and don't keep the change for a second PR tonight.
      `REJECT`: discard the change (`git checkout -- . && git clean -fd admin/src/app/import
src/storybook`) and note what you tried so you don't repeat it.
4. Stop trying when any of these happens:
   - 60 tries tonight, or 6 hours since you started;
   - 8 rejects in a row;
   - every state not in `accepted.json` at similarity 0.85 or above, with no gate broken
     anywhere (a correct match tops out near 0.88);
   - the guard said the PR is full (step 3.4), or its `left` figure is under 5k, since few
     changes are that small;
   - a usage or rate limit error. Then don't open or merge anything new; push the branch as it
     stands (only kept commits) and stop.
5. If nothing was kept, stop: no PR tonight.
6. `npm run verify` and `node $T/scripts/hill/guard.mjs` must pass. Push and open the PR.

## The pull request

- Title: `feat: bring the import screens closer to the design` (or `fix:` if the night only
  fixed broken gates). Body: the score before and after, the states that moved, what you tried
  and dropped, and anything stuck outside the fence, and whether the night stopped because
  the PR was full. Flytrap refuses a diff over 100,000 characters, so the guard holds the diff
  to 85,000 and the climb stops adding changes there. The 15,000 left is for review fixes.
  Never open a PR the guard fails.
- Start the body with the attribution lines the session gives you, assign `oak-wildwood`, and
  request their review.
- Comment `@flytrap` for a review. Oak authorized this for hill-climb PRs, at most twice per PR.
- When the review lands, fix every actionable finding in one pass, with the same fence and
  checks. Run the trusted guard as `node $T/scripts/hill/guard.mjs --review`, which allows up
  to 95,000 characters so the fixes can use the room held back for them. If they would still
  go over, push the fixes that fit, leave the PR open, comment why, and stop. Request a second
  review only if the fixes changed behavior or structure, not for wording or small cleanups.
  Reply on each finding you decline, saying why.
- Squash-merge when `check`, `secrets`, `conventional` and `storybook` are green, Chromatic's
  `UI Tests` status is green, and Flytrap has nothing actionable left. Oak authorized merging
  hill-climb PRs on these terms. `UI Tests` stays pending until Oak accepts the night's visual
  changes in Chromatic: that is his review of how the screens look, story by story. While it is
  pending, leave the PR open and say in the PR (one comment) that it waits on his Chromatic
  review, with the link. If he denies a change, it's out: revert the commits behind the denied
  stories, rescore, and push, then wait for his review again.
- A red `secrets` check: stop at once, don't push a fix over it, and leave the PR for Oak.
- Anything else you can't get green in three tries: leave the PR open, comment why, and stop.

End by commenting on #61 with one line: the night's score before and after, and the PR link.
