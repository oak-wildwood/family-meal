# 0008: The household app is its own Angular app, served under /admin on the same site

- **Status:** Accepted
- **Date:** 2026-12-08
- **Amends:** [0007](0007-households-and-roles.md) (where admin mode lives)

## Context

Family Meal is turning into two products that share a database:

- **The recipe site.** A public recipe blog: Home, recipe pages and cook mode. Anyone can read
  it, it renders on the server and the CDN caches one copy for everyone
  ([0002](0002-angular-ssr-from-the-database.md)), and its JSON-LD has to stay right.
- **The household app.** Signed-in work for the household: importing and refining drafts,
  publishing and editing recipes, the household and its invites, and next the pantry and the
  meal plan (#29). It is where the AnyList replacement grows.

Today both live in one Angular app. The household pages already sit under `/admin`, load lazily
and render in the browser only (`RenderMode.Client`), so the split is half done. What is still
shared is the shell: one route table, one service worker, one web app manifest (with the share
target), one installed icon, and one bundle graph in which a public page can import admin code
by accident.

The site should stay just a recipe blog, with no general "admin" button. One thing should stay:
when an admin is reading a recipe, a small Edit link that only they see, which takes them to the
editor. There must be one editor, not one per app.

The RV trip planner split its admin the same way in principle (its ADR 014): an `admin/` folder
in the same repo with its own PWA (index.html, manifest, service worker, icons, router), shared
code imported from the main app and never copied, one `package.json`. It deploys as a second
Vercel project, because its functions hold a Firebase service-account key that must not sit in
the main project's preview builds.

## Decision

### Two Angular applications in one workspace

- **`site`** is the current app at the repo root (Home, recipe pages, cook mode, the practice
  shells). It keeps SSR, JSON-LD, the CDN cache headers and the noindex rules, unchanged.
- **`admin`** is a second application in `angular.json`, in `admin/`. It is client-only: no
  SSR, no `server.ts`, a static build with an `index.html` fallback. It gets the pages under
  `src/app/admin`, `src/app/drafts`, `src/app/import`, `src/app/household` and
  `src/app/auth`, the share page (`/share`), and later the pantry and the plan. It has its own
  shell and navigation (Drafts, Household, then Plan and Pantry) with the Account sheet in it.
- **Shared code is imported, never copied.** It moves to `src/shared/` behind a `@shared/*`
  path alias: the Supabase config and client, `AuthService` and the role guard, the `Recipe`
  model, `toJsonLd` and the display helpers, the recipe view the draft preview reuses, the logo,
  the theme toggle, the update toast and the design tokens in `src/styles.css`. Shared code never
  imports from either app. It is a folder with an alias, not a built library: one
  `package.json`, one lockfile, no workspaces, and one `npm run verify` and Storybook for both.
- **The edit page lives in the admin app only.** The draft preview and the recipe page render
  through the same shared recipe view, so the editor never needs the site's page.

### One Vercel project, one origin

Both apps build in the one Vercel project that serves the site today. The admin app's static
build goes into the site's output at `/admin/` (`baseHref: /admin/`), and `vercel.json` sends
any `/admin/...` path that is not a file to `/admin/index.html` before the catch-all SSR
rewrite. The APIs (`/api/import`, `/api/claude-card`, `/api/refresh-recipe`, `/api/config`)
stay where they are.

This differs from the RV planner on purpose:

- **Same origin keeps the Edit link possible.** Supabase keeps the session in the browser's
  storage, which belongs to one origin. On two `*.vercel.app` addresses the recipe page could
  never tell that an admin is signed in, and `vercel.app` is a public suffix, so no cookie can be
  shared between them. A shared parent domain would need a custom domain, which costs money.
- **There is no secret to isolate.** The RV admin is a separate project to keep a service key
  out of preview builds. The Family Meal server holds only the anon key; RLS and `publish_draft`
  enforce the roles ([0007](0007-households-and-roles.md)).
- **It costs nothing extra.** One project, one build per push, one deployment against the Hobby
  allowance, and nothing to configure in Supabase Auth: `/admin/welcome` and the invite email
  template keep working.

If the admin ever needs a secret (a service-role key to send invites, say), it moves to its own
Vercel project with an `admin/vercel.json`, and the site's `vercel.json` proxies `/admin/*` to
it with an external rewrite. The browser still sees one origin, so the Edit link keeps working.

### The Edit link on recipe pages

- **It stays browser-only and stays small.** The served HTML and its JSON-LD are the same for
  everyone, as [0007](0007-households-and-roles.md) requires. After hydration the recipe page
  checks for a stored Supabase session without loading `supabase-js`; only when one exists does
  it load the role check. Anonymous readers download nothing extra and never see a link.
- **Who sees it:** admins, because only they can edit a published recipe (0007's table). A
  member sees nothing on the public page for now; a later "Plan this" link for members can use
  the same check. Letting members edit recipes may come later; that changes 0007's role table
  and the policies, and the link's check widens with it.
- **It leaves the site.** Edit is a plain link to `/admin/recipes/<slug>/edit`, a full page
  load into the admin app, not a router navigation. After publish, the editor sends the browser
  back to `/recipes/<slug>`, which shows the edit at once because publishing clears that page's
  CDN cache (#108).
- **There is no other way into the admin app from the site.** No admin button, no sign-in link.
  The household opens the admin app from its own installed icon or by typing `/admin`.

### Two installable apps

- **Each app has its own manifest and service worker.** The admin app's manifest has
  `scope` and `start_url` of `/admin/`, its own name and icon, and the share target
  (`action: /admin/share`). Importing a shared recipe is household work, so the share sheet
  points at the app that does it. The site's manifest loses the share target.
- **Service worker scopes.** The admin worker is `/admin/sw.js` with scope `/admin/`; a browser
  gives a page to the worker with the longest matching scope, so it controls the admin pages. The
  site's worker (`/sw.js`, scope `/`) must still pass every `/admin/` request through untouched,
  so an admin page is never answered from the site's cache. Both workers keep the hand-written,
  network-first approach and the update toast.

## Consequences

- **The site's bundle and server no longer contain household pages,** and a public component
  can't import one, because the site's route table doesn't name them. A lint rule (or a spec
  that reads imports) keeps `src/app` from importing `admin/`.
- **A one-time reinstall.** Oak installs the admin app on the phone from `/admin` to get the share
  target back on the share sheet, and can keep or remove the site's icon. Until then, sharing a
  recipe to the old icon still opens the site's `/share`, so for a while that route stays on the
  site as a tiny page that forwards to `/admin/share` with the query string from the address
  bar. It has to forward in the browser, not with a server redirect: the installed site worker
  answers every `/share` navigation with a cached query-less `/share` page, and a worker can't
  answer a navigation with a redirect. The same PR drops the worker's `/share` special case and
  bumps `VERSION`.
- **Install the household app first.** The site's scope (`/`) contains the admin's (`/admin/`).
  When the outer app is already installed, Chrome shows no install prompt on the inner one and
  the outer app can capture its links ([web.dev](https://web.dev/articles/building-multiple-pwas-on-the-same-domain)).
  So on a phone, install the household app from `/admin`, then the site from `/`; with the
  site's icon already there, remove it first. Each app has its own `id`, name and icon (the
  household's is the same mark, amber on near-black), so the two icons are told apart.
  `docs/installing-the-apps.md` has the steps.
- **Two apps to keep in step.** Shared code changes are seen by both builds and both test runs;
  `npm run verify` builds both. Storybook stays one, with stories from both apps.
- **Bookmarks keep working.** Every admin URL keeps its path: `/admin`, `/admin/import`,
  `/admin/drafts/:id`, `/admin/drafts/:id/preview`, `/admin/recipes/:slug/edit`,
  `/admin/household`, `/admin/welcome`, `/admin/sign-in` and `/admin/no-access`.
- **Moving the admin to its own Vercel project later stays a packaging change,** as above.

## Not chosen

- **Keep one Angular app and give `/admin` its own layout.** Least work, but the service worker,
  manifest, share target and route table stay shared, so the site keeps carrying household
  concerns, and the planner keeps growing inside the blog.
- **Two Vercel projects on two addresses, as in the RV planner.** Loses the Edit link (no shared
  session), or needs a paid custom domain and cookie-based sessions to get it back, and doubles
  the deploys counted against the Hobby plan.
- **Edit in place on the public page.** Two edit implementations, or an editor shipped in the
  public bundle, and edit state mixed into a page the CDN caches for everyone.

## Work this sets up

Each is its own PR, in this order. None changes what a public page serves.

1. **Move shared code to `src/shared/`** behind `@shared/*`. A refactor with no behavior change.
2. **Scaffold the admin app** in `admin/`: `angular.json` project, client-only build into
   `/admin/`, the `vercel.json` rewrite, its shell and navigation, its service worker and
   manifest; move the household pages into it and delete their routes from the site. The site's
   worker passes `/admin/` through. The site keeps `/share` unchanged until step 3, so the share
   sheet never lands on Home.
3. **Move the share target** to the admin manifest (`/admin/share`), turn the site's `/share`
   into the browser-side forwarder, drop the site worker's `/share` special case and bump its
   `VERSION`, and note the reinstall.
4. **Make the Edit link light:** check for a stored session before loading `supabase-js`, link
   out with a full page load, and return to the recipe after publish.
5. **Admin app icon** from a new SVG in `scripts/icons/` (a canvas board first).
