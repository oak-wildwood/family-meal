# Inviting someone to the household

Signup is off (ADR 0007), so an invite is the only way in. It takes two steps: add the invite
in the app, then send the email from the Supabase dashboard.

1. Sign in, open **Account → Household**, enter their email, pick a role and tap **Add invite**.
   - **Member**: pantry and meal plan.
   - **Admin**: also recipes, photos and people.
2. In the Supabase dashboard, open **Authentication → Users → Invite user** and enter the same
   address. The Household page links there.
3. They open the email, choose a password on the site's Welcome page, and land as a member
   (or on the drafts page, as an admin). Their invite is claimed the first time they sign in.

To remove someone, tap **Remove** twice on the Household page. They keep their login but see
only what the public sees from their next visit.

## One-time setup on the hosted project

The invite email must link to the site's own Welcome page, which verifies the one-time token.
`supabase/config.toml` declares that template (`supabase/templates/invite.html`) and the Site
URL, and one command sends them to the hosted project. From the repo, on the machine where
`supabase link` was run:

    npm run supabase:config

It shows what will change and asks before writing anything (the default is no). Expect:

- **Site URL**: the production site, `https://family-meal-ten.vercel.app`. The script sets it
  through `SUPABASE_AUTH_SITE_URL`, so the hosted project never gets the file's localhost value.
- **Invite email**: the subject and the body from `supabase/templates/invite.html`.
- Possibly **sign-ups off** and a **5 MiB upload limit**, if the hosted project still has
  Supabase's defaults. Both match what the app expects.

The CLI (3.x) says settings the file doesn't declare, such as redirect URLs, SMTP and rate
limits, keep their hosted values. To see the list without being asked anything, run
`SUPABASE_AUTH_SITE_URL=https://family-meal-ten.vercel.app supabase config diff` first. If it
lists settings beyond the ones above, answer no and add their hosted values to `config.toml`
(or ask) before pushing. Run the push again whenever the template changes.

The default template sends people through Supabase's own redirect instead, which lands on the
home page signed in but without a password, so they couldn't sign in again later.

Supabase's built-in email sender allows only a few emails an hour, which is enough for a
household. A custom SMTP sender is the fix if invites stop arriving.
