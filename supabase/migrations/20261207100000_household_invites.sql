-- Household invites (ADR 0007, #101).
--
-- An admin adds an invite (email and role) on the Household page, then sends the invite
-- email from the Supabase dashboard. Signup stays off: the invite email is the only way in.
-- When the invited person first signs in, the app calls claim_invite(), which turns their
-- verified email into a membership.

-- An invite goes to the admin's own household unless it says otherwise.
alter table public.household_invites
  alter column household_id set default public.my_household_id();

-- Makes the caller a member of the household that invited their email, and returns their
-- role. Someone already in a household gets their role back and nothing changes. null when
-- signed out, when the email isn't verified yet, or when there is no unclaimed invite.
-- security definer: the caller isn't a member yet, so RLS would hide the invite and refuse
-- the membership; the function only ever acts for auth.uid() and their own verified email.
create function public.claim_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_email text;
  v_invite public.household_invites;
begin
  if v_uid is null then
    return null;
  end if;

  select m.role into v_role
  from public.household_members m
  where m.user_id = v_uid
  order by m.created_at, m.household_id
  limit 1;
  if found then
    return v_role;
  end if;

  select lower(btrim(u.email)) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;

  select * into v_invite
  from public.household_invites i
  where i.email = v_email and i.claimed_at is null
  order by i.created_at, i.id
  limit 1
  for update;
  if not found then
    return null;
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_invite.household_id, v_uid, v_invite.role)
  on conflict (household_id, user_id) do nothing;
  update public.household_invites set claimed_at = now() where id = v_invite.id;
  return v_invite.role;
end;
$$;

revoke all on function public.claim_invite() from public, anon;
grant execute on function public.claim_invite() to authenticated;

-- The people in the caller's household, with their sign-in email (there are no profiles
-- yet), for the Household page. Empty outside a household. security definer because
-- auth.users is not readable through the API.
create function public.household_people()
returns table (user_id uuid, email text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, m.role, m.created_at
  from public.household_members m
  join auth.users u on u.id = m.user_id
  where m.household_id = public.my_household_id()
  order by m.created_at, u.email;
$$;

revoke all on function public.household_people() from public, anon;
grant execute on function public.household_people() to authenticated;

-- Removing someone also drops the invite they claimed, so the admin can invite them again.
-- (An open invite is left alone: it is still waiting to be claimed.)
create function public.drop_claimed_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.household_invites i
  using auth.users u
  where u.id = old.user_id
    and i.household_id = old.household_id
    and i.email = lower(btrim(u.email))
    and i.claimed_at is not null;
  return old;
end;
$$;

create trigger household_members_drop_claimed_invite
  after delete on public.household_members
  for each row execute function public.drop_claimed_invite();
