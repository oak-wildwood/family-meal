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

The invite uses Supabase's own email. The free plan doesn't allow a custom email template
unless the project has its own SMTP sender, so the app works with the default one: its link
goes to Supabase, which checks it and sends the person to the **Site URL** with their session in
the address. The site's `index.html` forwards that to `/admin/welcome`, where they choose a
password.

So the hosted project needs one setting: in the Supabase dashboard, **Authentication → URL
Configuration → Site URL** must be the production site, `https://family-meal-ten.vercel.app`.

`npm run supabase:config` sets the same thing from `supabase/config.toml` (with the production
Site URL), along with sign-ups off and a 5 MiB upload limit. It shows what will change and
asks before writing anything. It's optional while the dashboard already has those values.

Supabase's built-in email sender allows only a few emails an hour, which is enough for a
household. A custom SMTP sender is the fix if invites stop arriving, and it would also allow a
custom invite email.
