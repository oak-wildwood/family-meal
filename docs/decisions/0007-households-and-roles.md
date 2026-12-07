# 0007: Households and roles: admin, member and public viewer

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

Until now one owner signs in and every private row belongs to that person through `owner_id`.
[0001](0001-supabase-backend.md) kept that column so "a household can be added later without
reshaping the tables". Three coming features need more than one person: an admin mode on public
recipe pages, a pantry editor and meal planning. The pantry and the plan are for the household,
not for the public, and not everyone in the household should edit the published recipes.

## Decision

### Roles

A role belongs to a person's **membership in a household**, held in `household_members`:

| Can… | Admin | Member | Public viewer |
|---|---|---|---|
| Read recipes and cook mode | Yes | Yes | Yes |
| See edit affordances on recipe pages (admin mode) | Yes | No | No |
| Import, refine and publish drafts | Yes | No | No |
| Edit or delete published recipes, upload photos | Yes | No | No |
| Read and edit the pantry and the meal plan | Yes | Yes | No |
| Add standard ingredient names | Yes | Yes | No |
| Rename or delete standard ingredient names | Yes | No | No |
| Invite, change or remove members | Yes | No | No |

Anyone without a membership, signed out or signed in, is a **public viewer**: the anon role
sees exactly what it sees today. More than one admin is allowed; a trigger stops the last admin
leaving or being demoted, so the household can't lock itself out. Members can't import or
publish recipes, because each recipe is a public page under the site's name. Letting members
import drafts for an admin to publish is a possible later step.

### One household, modeled as a table

There is one household. It is still a `households` row, and household-owned rows (`recipes`,
`ingredients`, `pantry_items`, `meal_plan_entries`) carry `household_id`, so policies check
membership instead of matching the owner's user id. Recipes belong to the household: any admin edits
any recipe, and `created_by` records who made it. Drafts stay per person (`owner_id`): a draft
is work in progress, and only publishing checks the role.

### Roles are read from the table, not the token

Policies call `security definer` helpers: `is_household_member(h)`, `is_household_admin(h)` and
`my_household_id()`. Wrapped as `(select …)`, the argument-free `my_household_id()` runs once per
statement; the other two take the row's `household_id`, so they run per row, as one lookup on
`household_members`' primary key each. The role is
not copied into the JWT with a custom access token hook: a token keeps its claims until it
refreshes, up to an hour, so a removed member would keep access that long. The app reads the
caller's role from `household_members` once after sign-in.

### Invites

Signup stays off. An admin adds an invite (email and role) in the app, which writes
`household_invites`. The invite email is sent from the Supabase dashboard (Authentication →
Invite user), because sending it from the app needs the service-role key, which stays out of the
SSR server ([0005](0005-import-runs-in-the-ssr-server.md)). On first sign-in the app calls
`claim_invite()`, a `security definer` function that matches the caller's email to an unclaimed
invite and creates the membership. Removing a member deletes the membership row; their login
still works but every household policy refuses them. No profiles (display names) yet.

### Admin mode is browser-only

Recipe pages render on the server, the CDN keeps one copy for everyone, and the server never
knows who is signed in (the session lives in the browser). So admin mode is added after
hydration, when the browser knows `role()` is `admin`. The served HTML and its JSON-LD stay
identical for everyone, and AnyList never sees an edit button.

## Adding more households later

The schema already scopes rows by `household_id`, so a second household needs no data
reshaping. What changes:

1. **Split site admin from household admin.** Today the admin of the one household edits the
   public recipes. With several, add a `site_admins (user_id)` table and point the recipe,
   photo and `publish_draft` checks at `is_site_admin()`; pantry and plan policies stay as they
   are.
2. **Let a person pick their household.** `my_household_id()` returns the one membership. With
   several, the app keeps the chosen household (a switcher) and passes it explicitly; the
   policies already check membership row by row.
3. **Decide whose ingredient names are shared.** Standard names are per household, and recipes
   reference the site household's names. Either other households map onto them or the names
   become global. This is the one open design question, and it waits for a second household.
4. **Invites already carry the household,** so an admin of any household invites to their own.

## Consequences

- One migration moves every owner policy onto household roles, in a single transaction, and the
  hosted database needs `supabase db push --remote` after it merges.
- Every policy gets database tests for anon, a signed-in non-member, a member and an admin, and a
  second-household fixture proves households can't see each other's pantry.
- The guards change from "signed in" to "has the role": `adminGuard` for `/admin/**`,
  `householdGuard` for `/pantry` and `/plan`.
- Supabase's built-in email sender allows only a few emails an hour on the Free plan. That is
  enough for a household; a custom SMTP sender is the fix if invites stop arriving.
