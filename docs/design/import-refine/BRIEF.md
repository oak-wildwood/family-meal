# Design brief: importing and refining a recipe

## Context

Family Meal is a small, phone-first recipe site. Every recipe is a **public page** under the owner's name, and every recipe page must also import cleanly into the AnyList app.

This brief adds **importing a recipe from a link**: a recipe website, or a recipe card made in Claude. The owner shares the link from their phone's share sheet (Android, installed web app) or pastes it in. The server reads the recipe and creates a **private draft** that only the owner can see. The owner refines the draft, then publishes it as a public page.

**The key constraint:** imported text is someone else's writing. The description and steps must be rewritten in the owner's own words before the recipe can go public. The source stays credited as a "Based on" link. Ingredient lines (quantities and items) are facts and can stay as imported. **Refinement is the heart of this design, not a side step.**

There is one user, the site owner, signed in. It isn't a multi-user admin tool, so keep it calm and personal, not a dashboard.

## Visual system

Extend the existing canvas; no new visual language.
- Use the existing tokens only: `--bg`, `--surface`, `--chip`, `--text`, `--muted`, `--line`, `--border`, `--accent`, `--accent-btn`, `--accent-soft`, `--on-accent`, `--mark`, `--scrim`, the `--serif` and `--sans` font stacks, and `--gutter` and `--content` for layout.
- Light and dark, both following the system setting, with the existing manual toggle.
- Reuse existing patterns where they fit: the recipe page layout, chips for tags, the checklist `.check` and `.box` style, and the stepper.

## Hard requirements

- Phone first: **360px wide**, no horizontal scroll, touch targets at least **44px**, inputs at **16px or larger** (iOS zooms otherwise), and padding for safe areas (notch, home bar).
- It must work one-handed: the primary action within thumb reach, and long forms broken into sections you can scan.
- Every state below needs a frame, including the failures and the empty states.

## Screens and states

### 1. Import (entry from the share sheet or paste)
- **Arriving:** shows the shared link (domain plus title if known) and an **Import** button. Also a paste field for when nothing was shared.
- **Importing:** progress for a fetch that takes a few seconds. Tell the owner what's happening ("Reading the recipe from example.com…").
- **Failures**, each with a clear next step:
  - The page has no recipe data (offer "Paste the recipe text instead").
  - The site blocked the request or the page didn't load (retry, or paste).
  - The link is already a Family Meal recipe (open it).
  - This source is already imported (open the existing draft, or the published recipe).
- **Success:** goes straight to Draft review.

### 2. Draft review and refinement (the core screen)
A draft has three kinds of fields, and the design should make the difference obvious at a glance:

- **Must change before publishing:** the description and every step, marked as *copied from source*. Each step shows the original text for reference (collapsible, visually secondary) next to the owner's rewrite. A step counts as done when its rewrite differs from the original, or when the owner marks it "written myself" (for card recipes the owner wrote in Claude).
- **Guesses to confirm:** each ingredient line is split into quantity, unit and item, and matched to a *standard ingredient name* used for the pantry and shopping list ("brown lentils, rinsed" → "brown lentils"). Highlight uncertain splits and matches. Confirming a match should take one tap, and changing one should be quick: suggestions from existing names, or create a new one.
- **Gaps to fill:** missing prep, cook or total time (AnyList shows them, so they matter), servings, category and tags (chips; reuse existing tags first).
- **Fixed facts:** the source link ("Based on example.com"), not editable but visible.

Also needed:
- A **progress summary** at the top or bottom: "3 steps to rewrite · 2 ingredients to confirm · cook time missing". Tapping an item jumps to it.
- **Publish** stays disabled until nothing *must change* is left. Show why it's disabled.
- Saving is automatic or obvious; a draft can be left and picked up later.
- Ingredient groups ("For the dressing") and step titles (optional short labels) exist on recipes; the editor needs room for them without cluttering the common case.
- A photo is optional: add one, or keep none.

### 3. Preview
The draft rendered exactly as the public recipe page will look, with a clear "Preview, not published" marker and a way back to editing.

### 4. Publish confirmation
- Shows the **slug and full URL** (`/recipes/<slug>`), editable here for the last time. Say plainly that it can't change after publishing (people save these links in AnyList).
- States that the recipe will be **public under the owner's name**.
- After publishing: a success state with Open recipe, Copy link, and "Back to drafts".

### 5. Drafts list (`/admin`)
- Each draft shows its name, source domain, when it was imported, and how much is left ("2 to fix" or "Ready to publish").
- An empty state that tells the owner how to import (share a link from the browser, or paste one).
- Delete a draft, with a confirm or an undo.

## Out of scope
Editing already-published recipes, sign-in screens, the meal plan and pantry, and multi-user anything.

## Deliverables
Frames for every screen and state above at 360px, light and dark. Also the draft-review components on their own: the copied-vs-rewritten step, the ingredient line with its standard-name match, the progress summary, and the disabled-with-reason Publish button.
