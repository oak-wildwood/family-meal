-- Row-level security for recipe drafts (#65). Run with `supabase test db`.
--
-- A draft holds someone else's text until the owner rewrites it, so nobody but the owner
-- may read it: not the anon key, and not a second signed-in account. Invented users and
-- rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(17);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-test@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'other-test@example.test');

-- The admin's household (ADR 0007); the other account is the admin of a second one.
insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Other household');
insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'admin');

insert into public.recipe_drafts (id, owner_id, source_kind, source_url, based_on, original, content) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'site',
   'https://recipes.example.test/soup', 'https://recipes.example.test/soup',
   '{"description": "Copied text.", "steps": ["Copied step."]}',
   '{"name": "Test Soup"}');

-- ---------------------------------------------------------------------------------
-- Anonymous client
-- ---------------------------------------------------------------------------------
set local role anon;

select throws_ok($$select 1 from public.recipe_drafts$$, '42501', null, 'anon cannot read drafts');
select throws_ok(
  $$insert into public.recipe_drafts (owner_id, source_kind, content)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pasted', '{}')$$,
  '42501', null, 'anon cannot insert a draft');
select throws_ok($$update public.recipe_drafts set content = '{}'$$, '42501', null, 'anon cannot update a draft');
select throws_ok($$delete from public.recipe_drafts$$, '42501', null, 'anon cannot delete a draft');

-- ---------------------------------------------------------------------------------
-- A signed-in user who does not own the draft
-- ---------------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);

select is_empty($$select 1 from public.recipe_drafts$$, 'another account sees no drafts');
select throws_ok(
  $$insert into public.recipe_drafts (owner_id, source_kind, content)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pasted', '{}')$$,
  '42501', null, 'another account cannot insert a draft as the owner');
select is_empty(
  $$update public.recipe_drafts set content = '{"name": "Hacked"}' returning 1$$,
  'another account cannot update the owner''s draft');
select is_empty($$delete from public.recipe_drafts returning 1$$, 'another account cannot delete the owner''s draft');
select lives_ok(
  $$insert into public.recipe_drafts (source_kind, source_url, content)
    values ('site', 'https://recipes.example.test/soup', '{}')$$,
  'another account can import the same link into its own drafts');

-- ---------------------------------------------------------------------------------
-- The owner
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select results_eq(
  $$select id from public.recipe_drafts$$,
  $$values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid)$$,
  'the owner sees only their own draft');
select lives_ok(
  $$update public.recipe_drafts set content = '{"name": "Test Soup, rewritten"}'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$$,
  'the owner can edit a draft');
select throws_ok(
  $$update public.recipe_drafts set original = '{"description": "Something else."}'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$$,
  '23514', null, 'the original text cannot change');
select throws_ok(
  $$insert into public.recipe_drafts (source_kind, source_url, content)
    values ('site', 'https://recipes.example.test/soup', '{}')$$,
  '23505', null, 'the same link cannot be imported twice');
select throws_ok(
  $$insert into public.recipe_drafts (source_kind, content) values ('scraped', '{}')$$,
  '23514', null, 'the source kind is one of the three');
select throws_ok(
  $$update public.recipe_drafts set owner_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$$,
  '42501', null, 'the owner cannot hand a draft to another account');
select lives_ok(
  $$delete from public.recipe_drafts where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$$,
  'the owner can delete a draft');
select lives_ok(
  $$insert into public.recipe_drafts (id, source_kind, source_url, based_on, original, content, created_at)
    values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'site', 'https://recipes.example.test/soup',
            'https://recipes.example.test/soup', '{"description": "Copied text."}', '{}', now() - interval '1 day')$$,
  'the owner can put a deleted draft back (undo)');

select * from finish();

rollback;
