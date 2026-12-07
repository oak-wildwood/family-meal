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
The local stack gets this from `supabase/config.toml`. The hosted project needs it set by hand:

- **Authentication → URL Configuration → Site URL**: the production site,
  `https://family-meal-ten.vercel.app`.
- **Authentication → Emails → Invite user**: replace the link in the message body with the one
  in `supabase/templates/invite.html`:

  ```html
  <a href="{{ .SiteURL }}/admin/welcome?token_hash={{ .TokenHash }}&type=invite">Accept the invite</a>
  ```

The default template sends people through Supabase's own redirect instead, which lands on the
home page signed in but without a password, so they couldn't sign in again later.

Supabase's built-in email sender allows only a few emails an hour, which is enough for a
household. A custom SMTP sender is the fix if invites stop arriving.
