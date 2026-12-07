-- Invites (#101): claim_invite() and household_people(). Run with `supabase test db`.
-- Invented users inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

--   aaaa  admin of the test household
--   9999  invited, email verified
--   8888  invited, email not verified yet
--   7777  verified, never invited
insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin-test@example.test', now()),
  ('99999999-9999-4999-8999-999999999999', 'Friend-Test@Example.test', now()),
  ('88888888-8888-4888-8888-888888888888', 'pending-test@example.test', null),
  ('77777777-7777-4777-8777-777777777777', 'stranger-test@example.test', now());

insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household');
insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin');

set local role authenticated;

-- The admin invites two people; the household comes from the admin.
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select lives_ok(
  $$insert into public.household_invites (email, role) values
    ('friend-test@example.test', 'member'), ('pending-test@example.test', 'admin')$$,
  'an admin invites without naming the household');
select is(
  (select count(*) from public.household_invites where household_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  2::bigint, 'invites go to the admin''s household');
select is(public.claim_invite(), 'admin', 'an admin claiming gets their role back');
select is(
  (select array_agg(email order by email) from public.household_people()),
  array['admin-test@example.test'], 'the admin sees the household''s people with their email');

-- Someone never invited gets nothing.
select set_config('request.jwt.claims', '{"sub": "77777777-7777-4777-8777-777777777777", "role": "authenticated"}', true);
select is(public.claim_invite(), null, 'no invite, no membership');
select is_empty($$select 1 from public.household_people()$$, 'someone in no household sees no people');

-- An unverified email can't claim.
select set_config('request.jwt.claims', '{"sub": "88888888-8888-4888-8888-888888888888", "role": "authenticated"}', true);
select is(public.claim_invite(), null, 'an unverified email can''t claim its invite');

-- The invited, verified person claims, whatever the case of their email.
select set_config('request.jwt.claims', '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select is(public.claim_invite(), 'member', 'claiming makes the invited person a member');
select is(public.my_household_id(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'in the inviting household');
select is(public.claim_invite(), 'member', 'claiming twice changes nothing');
select is((select count(*) from public.household_people()), 2::bigint, 'a member sees the household''s people');

reset role;
select isnt(
  (select claimed_at from public.household_invites where email = 'friend-test@example.test'),
  null, 'the invite is marked claimed');
select is(
  (select claimed_at from public.household_invites where email = 'pending-test@example.test'),
  null, 'the other invite stays open');

-- A removed member drops to public viewer, and a claimed invite can't bring them back.
delete from public.household_members where user_id = '99999999-9999-4999-8999-999999999999';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select is(public.claim_invite(), null, 'a removed member can''t reclaim a used invite');
select is(public.my_household_id(), null, 'a removed member has no household');

-- The admin can invite them again, and they rejoin.
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select lives_ok(
  $$insert into public.household_invites (email, role) values ('friend-test@example.test', 'admin')$$,
  'a removed member can be invited again');
select set_config('request.jwt.claims', '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select is(public.claim_invite(), 'admin', 'and rejoins with the new invite''s role');

set local role anon;
select throws_ok($$select public.claim_invite()$$, '42501', null, 'anon cannot claim invites');

select * from finish();

rollback;
