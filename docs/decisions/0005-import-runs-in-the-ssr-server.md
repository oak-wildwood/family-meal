# 0005: Importing a recipe runs in the SSR server; drafts live in Postgres

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

#61 imports a recipe from a link into a private draft, lets the owner rewrite and confirm it,
then publishes it. That needs three things the site doesn't have yet: somewhere to keep private
drafts, an owner who is signed in, and code that fetches a third-party page. [0004](0004-recipe-submission-api-queue-later.md)
put validated writes in a Supabase Edge Function, but that was for a skill sending a finished
recipe, not for a person editing a draft over several sittings.

## Decision

- **Drafts are a table, `recipe_drafts`, owner-only like the pantry.** The working copy is one
  `jsonb` document, so autosave writes one row, and the imported text is kept unchanged beside
  it (`original`, guarded by a trigger) so a rewrite can be told from a copy.
- **The owner signs in with Supabase Auth (email and password).** Signup is off, so the owner's
  account is the only one. The browser keeps the session; owner pages (`/admin/**`) render on the
  client and read the public Supabase config from `/api/config`, since a client-rendered page has
  no transfer state.
- **Fetching the link runs in the Express server** (`src/server.ts`, deployed as the Vercel
  function), as `POST /api/import`. It already runs on every request, is tested with the same
  Vitest setup as the app, and needs no second runtime (Deno) or deploy step. It checks the
  caller's token with Supabase Auth and writes the draft _with that token_, so RLS still decides
  what it can touch; the service-role key stays out of it.
- **Publishing is a Postgres function, `publish_draft`,** that runs as the caller and writes the
  recipe, its lines and steps in one transaction, refusing while text is still copied. The
  database, not the button, is what enforces the rewrite rule.

## Consequences

- The server now fetches URLs it is handed, so it must refuse private and loopback addresses,
  limit redirects, time and size, and check every redirect (#66).
- The rewrite rule exists twice: `draftProgress()` for the screen and `publish_draft` for the
  database. They compare text the same way (`normalizeText`), and both have tests.
- The service worker never caches a request that carries a token, or anything under `/api/`.
- 0004's `submit-recipe` function is still the plan for the skill; it can call `publish_draft`'s
  logic instead of repeating it.
- **The recipe's photo is copied, never hotlinked.** The import takes the Recipe's `image` (or the
  page's `og:image`), fetches it through the same SSRF guard, keeps it only if its bytes are a
  JPEG, PNG or WebP under the bucket's 5 MB limit, and stores it under `imports/` in
  `recipe-photos` as the owner. Any failure just leaves the draft without a photo. A source photo
  is someone else's work and can't be rewritten like the text, so the draft says where it came
  from and invites replacing it; photos the owner adds go under `uploads/`, resized in the
  browser to 1600px JPEG.
