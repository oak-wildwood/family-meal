-- Row-level security tests. Run with `supabase test db`.
--
-- The anon key is public, so these pin down what each role can do (ADR 0007): anon and a
-- signed-in non-member read recipes and nothing else; a member reads and writes the
-- household's pantry and meal plan; an admin also writes recipes, photos and the member
-- list. A second household proves households can't see each other's rows. Invented users
-- and rows inside a transaction that rolls back, so nothing depends on the seed.
--
-- 42501 is "insufficient_privilege": raised both by a missing table privilege
-- ("permission denied for table") and by an RLS policy rejecting a written row.

begin;

create extension if not exists pgtap with schema extensions;

select plan(109);

-- Fixtures, created as the database owner (which bypasses RLS).
--   aaaa  admin of the test household
--   dddd  member of the test household
--   bbbb  admin of a second household
--   eeee  signed in, in no household
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin-test@example.test'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'member-test@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'other-test@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'nobody-test@example.test');

insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Other household');

insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'member'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'admin');

insert into public.household_invites (household_id, email, role, invited_by) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'friend-test@example.test', 'member', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

insert into public.ingredients (id, household_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test lentils'),
  ('77777777-7777-4777-8777-777777777777', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'other lentils');

insert into public.recipes (id, household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes) values
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
   'test-lentil-soup', 'Test Lentil Soup', 'A made-up recipe for tests.', 4, 5, 20, 25);

insert into public.recipe_ingredients (id, recipe_id, position, qty, unit, item, ingredient_id) values
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 1, 1, 'cup',
   'test lentils, rinsed', '11111111-1111-4111-8111-111111111111');

insert into public.recipe_steps (id, recipe_id, position, text) values
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 1, 'Simmer.');

insert into public.pantry_items (id, household_id, ingredient_id) values
  ('55555555-5555-4555-8555-555555555555', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
   '11111111-1111-4111-8111-111111111111');

insert into public.meal_plan_entries (id, household_id, plan_date, meal, recipe_id, kind) values
  ('66666666-6666-4666-8666-666666666666', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2030-01-01', 'dinner',
   '22222222-2222-4222-8222-222222222222', 'cook');

insert into storage.objects (id, bucket_id, name, owner_id) values
  ('88888888-8888-4888-8888-888888888888', 'recipe-photos', 'test-photo.jpg', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

-- Every table in public has RLS switched on.
select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint,
  'row-level security is enabled on every public table'
);

-- ---------------------------------------------------------------------------------
-- Anonymous client
-- ---------------------------------------------------------------------------------
set local role anon;

select isnt_empty($$select 1 from public.recipes$$, 'anon can read recipes');
select isnt_empty($$select 1 from public.recipe_ingredients$$, 'anon can read recipe ingredients');
select isnt_empty($$select 1 from public.recipe_steps$$, 'anon can read recipe steps');
select isnt_empty($$select 1 from public.ingredients$$, 'anon can read ingredients');

select throws_ok($$select 1 from public.pantry_items$$, '42501', null, 'anon cannot read the pantry');
select throws_ok($$select 1 from public.meal_plan_entries$$, '42501', null, 'anon cannot read the meal plan');
select throws_ok($$select 1 from public.households$$, '42501', null, 'anon cannot read households');
select throws_ok($$select 1 from public.household_members$$, '42501', null, 'anon cannot read members');
select throws_ok($$select 1 from public.household_invites$$, '42501', null, 'anon cannot read invites');

select throws_ok(
  $$insert into public.recipes (household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'anon-recipe', 'Anon', 'x', 1, 0, 0, 0)$$,
  '42501', null, 'anon cannot insert a recipe');
select throws_ok($$update public.recipes set name = 'Hacked'$$, '42501', null, 'anon cannot update a recipe');
select throws_ok($$delete from public.recipes$$, '42501', null, 'anon cannot delete a recipe');
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id)
    values ('22222222-2222-4222-8222-222222222222', 2, 'x', '11111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'anon cannot insert a recipe ingredient');
select throws_ok($$update public.recipe_ingredients set item = 'x'$$, '42501', null, 'anon cannot update a recipe ingredient');
select throws_ok($$delete from public.recipe_ingredients$$, '42501', null, 'anon cannot delete a recipe ingredient');
select throws_ok(
  $$insert into public.recipe_steps (recipe_id, position, text)
    values ('22222222-2222-4222-8222-222222222222', 2, 'x')$$,
  '42501', null, 'anon cannot insert a recipe step');
select throws_ok($$update public.recipe_steps set text = 'x'$$, '42501', null, 'anon cannot update a recipe step');
select throws_ok($$delete from public.recipe_steps$$, '42501', null, 'anon cannot delete a recipe step');
select throws_ok(
  $$insert into public.ingredients (household_id, name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'anon thing')$$,
  '42501', null, 'anon cannot insert an ingredient');
select throws_ok($$update public.ingredients set name = 'x'$$, '42501', null, 'anon cannot update an ingredient');
select throws_ok($$delete from public.ingredients$$, '42501', null, 'anon cannot delete an ingredient');
select throws_ok(
  $$insert into public.pantry_items (household_id, ingredient_id)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'anon cannot insert a pantry item');
select throws_ok($$update public.pantry_items set on_hand = false$$, '42501', null, 'anon cannot update the pantry');
select throws_ok($$delete from public.pantry_items$$, '42501', null, 'anon cannot delete a pantry item');
select throws_ok(
  $$insert into public.meal_plan_entries (household_id, plan_date, meal, recipe_id, kind)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2030-01-02', 'lunch', '22222222-2222-4222-8222-222222222222', 'cook')$$,
  '42501', null, 'anon cannot insert a meal plan entry');
select throws_ok($$update public.meal_plan_entries set meal = 'lunch'$$, '42501', null, 'anon cannot update the meal plan');
select throws_ok($$delete from public.meal_plan_entries$$, '42501', null, 'anon cannot delete a meal plan entry');
select throws_ok($$update public.households set name = 'x'$$, '42501', null, 'anon cannot rename a household');
select throws_ok($$delete from public.household_members$$, '42501', null, 'anon cannot remove members');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('recipe-photos', 'anon.jpg')$$,
  '42501', null, 'anon cannot upload a recipe photo');
select throws_ok($$select public.my_household_id()$$, '42501', null, 'anon cannot call the role helpers');

-- ---------------------------------------------------------------------------------
-- Signed in, in no household: a public viewer
-- ---------------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "role": "authenticated"}', true);

select isnt_empty($$select 1 from public.recipes$$, 'a non-member can read recipes');
select is_empty($$select 1 from public.pantry_items$$, 'a non-member sees no pantry');
select is_empty($$select 1 from public.meal_plan_entries$$, 'a non-member sees no meal plan');
select is_empty($$select 1 from public.households$$, 'a non-member sees no household');
select is_empty($$select 1 from public.household_members$$, 'a non-member sees no members');
select is(public.my_household_id(), null, 'a non-member has no household');
select throws_ok(
  $$insert into public.recipes (household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'forged-recipe', 'Forged', 'x', 1, 0, 0, 0)$$,
  '42501', null, 'a non-member cannot insert a recipe');
select throws_ok(
  $$insert into public.household_members (household_id, user_id, role)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'admin')$$,
  '42501', null, 'a non-member cannot add themselves to a household');
select throws_ok(
  $$insert into public.recipe_drafts (source_kind, content) values ('pasted', '{}')$$,
  '42501', null, 'a non-member cannot start a draft');
select is_empty($$update public.pantry_items set on_hand = false returning id$$, 'a non-member cannot update the pantry');
select is_empty($$delete from public.pantry_items returning id$$, 'a non-member cannot delete pantry items');
select is_empty($$update public.meal_plan_entries set meal = 'lunch' returning id$$, 'a non-member cannot update the meal plan');
select is_empty($$delete from public.meal_plan_entries returning id$$, 'a non-member cannot delete meal plan entries');
select is_empty($$update public.ingredients set name = 'hacked' returning id$$, 'a non-member cannot rename ingredients');
select is_empty($$delete from public.ingredients returning id$$, 'a non-member cannot delete ingredients');
select is_empty($$update public.recipe_steps set text = 'x' returning id$$, 'a non-member cannot change steps');
select is_empty($$delete from public.recipe_ingredients returning id$$, 'a non-member cannot delete ingredient lines');
select is_empty($$update public.households set name = 'Mine' returning id$$, 'a non-member cannot rename a household');
select is_empty($$update public.household_members set role = 'member' returning user_id$$, 'a non-member cannot change roles');
select is_empty($$delete from public.household_members returning user_id$$, 'a non-member cannot remove members');
select is_empty($$delete from public.household_invites returning id$$, 'a non-member cannot delete invites');

-- ---------------------------------------------------------------------------------
-- A household member
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "role": "authenticated"}', true);

select is(public.my_household_id(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'a member''s household is theirs');
select is((select count(*) from public.households), 1::bigint, 'a member sees their household');
select is((select count(*) from public.household_members), 2::bigint, 'a member sees who is in their household');
select is_empty($$select 1 from public.household_invites$$, 'a member sees no invites');
select is((select count(*) from public.pantry_items), 1::bigint, 'a member reads the pantry');
select is((select count(*) from public.meal_plan_entries), 1::bigint, 'a member reads the meal plan');

select lives_ok(
  $$insert into public.ingredients (name) values ('member beans')$$,
  'a member can add an ingredient name (household defaults to theirs)');
select lives_ok(
  $$insert into public.pantry_items (ingredient_id)
    select id from public.ingredients where name = 'member beans' and household_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$$,
  'a member can add to the pantry');
select isnt_empty($$update public.pantry_items set running_low = true returning id$$, 'a member can update the pantry');
select lives_ok(
  $$insert into public.meal_plan_entries (plan_date, meal, recipe_id, kind, source_entry_id)
    values ('2030-01-02', 'lunch', '22222222-2222-4222-8222-222222222222', 'leftover', '66666666-6666-4666-8666-666666666666')$$,
  'a member can plan a leftover from the household''s cook entry');
select isnt_empty($$delete from public.meal_plan_entries where plan_date = '2030-01-02' returning id$$, 'a member can remove a meal plan entry');

select is_empty($$update public.ingredients set name = 'renamed' where id = '11111111-1111-4111-8111-111111111111' returning id$$, 'a member cannot rename an ingredient');
select is_empty($$delete from public.ingredients where id = '11111111-1111-4111-8111-111111111111' returning id$$, 'a member cannot delete an ingredient');
select throws_ok(
  $$insert into public.recipes (slug, name, description, servings, prep_minutes, cook_minutes, total_minutes)
    values ('member-recipe', 'Member', 'x', 1, 0, 0, 0)$$,
  '42501', null, 'a member cannot insert a recipe');
select is_empty($$update public.recipes set name = 'Hacked' returning id$$, 'a member cannot update a recipe');
select is_empty($$delete from public.recipes returning id$$, 'a member cannot delete a recipe');
select throws_ok(
  $$insert into public.recipe_steps (recipe_id, position, text) values ('22222222-2222-4222-8222-222222222222', 2, 'x')$$,
  '42501', null, 'a member cannot add a step');
select is_empty($$update public.recipe_ingredients set item = 'x' returning id$$, 'a member cannot change ingredient lines');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('recipe-photos', 'member.jpg')$$,
  '42501', null, 'a member cannot upload a recipe photo');
select throws_ok(
  $$insert into public.recipe_drafts (source_kind, content) values ('pasted', '{}')$$,
  '42501', null, 'a member cannot start a draft');
select is_empty(
  $$update public.household_members set role = 'admin' where user_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' returning user_id$$,
  'a member cannot promote themselves');
select throws_ok(
  $$insert into public.household_invites (household_id, email, role)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'pal-test@example.test', 'admin')$$,
  '42501', null, 'a member cannot invite anyone');
select is_empty($$update public.households set name = 'Mine' returning id$$, 'a member cannot rename the household');

-- ---------------------------------------------------------------------------------
-- The admin of another household
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);

select is_empty($$select 1 from public.pantry_items$$, 'another household sees none of this pantry');
select is_empty($$select 1 from public.meal_plan_entries$$, 'another household sees none of this meal plan');
select is((select count(*) from public.household_members), 1::bigint, 'another household sees only its own members');
select is_empty($$update public.recipes set name = 'Hacked' returning id$$, 'another household''s admin cannot update this recipe');
select is_empty($$delete from public.recipe_steps returning id$$, 'another household''s admin cannot delete this recipe''s steps');
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id)
    values ('22222222-2222-4222-8222-222222222222', 2, 'x', '77777777-7777-4777-8777-777777777777')$$,
  '42501', null, 'another household''s admin cannot add a line to this recipe');
select throws_ok(
  $$insert into public.pantry_items (household_id, ingredient_id)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'another household cannot write this pantry');
select throws_ok(
  $$insert into public.pantry_items (ingredient_id) values ('11111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'a pantry item cannot point at another household''s ingredient');
select throws_ok(
  $$insert into public.meal_plan_entries (plan_date, meal, recipe_id, kind, source_entry_id)
    values ('2030-01-02', 'lunch', '22222222-2222-4222-8222-222222222222', 'leftover', '66666666-6666-4666-8666-666666666666')$$,
  '23503', null, 'a leftover cannot point at another household''s cook entry');
select throws_ok(
  $$insert into public.household_members (household_id, user_id, role)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'admin')$$,
  '42501', null, 'another household''s admin cannot join this household');

-- ---------------------------------------------------------------------------------
-- The admin
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select lives_ok(
  $$insert into public.recipes (slug, name, description, servings, prep_minutes, cook_minutes, total_minutes)
    values ('admin-recipe', 'Admin Recipe', 'x', 2, 0, 0, 0)$$,
  'the admin can insert a recipe (household defaults to theirs)');
select is(
  (select household_id::text || ' ' || created_by::text from public.recipes where slug = 'admin-recipe'),
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'a new recipe records its household and who made it');
select isnt_empty($$update public.recipes set name = 'Renamed' where slug = 'test-lentil-soup' returning id$$, 'the admin can update any of the household''s recipes');
select lives_ok(
  $$insert into public.recipe_steps (recipe_id, position, text) values ('22222222-2222-4222-8222-222222222222', 2, 'Serve.')$$,
  'the admin can add a step');
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id)
    values ('22222222-2222-4222-8222-222222222222', 3, 'x', '77777777-7777-4777-8777-777777777777')$$,
  '42501', null, 'an ingredient line cannot point at another household''s ingredient');
select isnt_empty($$update public.ingredients set is_staple = true where id = '11111111-1111-4111-8111-111111111111' returning id$$, 'the admin can change an ingredient');
select throws_ok(
  $$insert into public.meal_plan_entries (plan_date, meal, recipe_id, kind)
    values ('2030-01-03', 'lunch', '22222222-2222-4222-8222-222222222222', 'leftover')$$,
  '23514', null, 'a leftover entry must name the cook entry it comes from');
select throws_ok(
  $$insert into public.meal_plan_entries (plan_date, meal, recipe_id, kind)
    values ('2030-01-03', 'brunch', '22222222-2222-4222-8222-222222222222', 'cook')$$,
  '23514', null, 'a meal is lunch or dinner');

select is((select count(*) from public.household_invites), 1::bigint, 'the admin reads invites');
select lives_ok(
  $$insert into public.household_invites (household_id, email, role)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'pal-test@example.test', 'member')$$,
  'the admin can invite someone');
select lives_ok(
  $$insert into public.household_members (household_id, user_id, role)
    values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'member')$$,
  'the admin can add a member');
select isnt_empty(
  $$update public.household_members set role = 'admin' where user_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' returning user_id$$,
  'the admin can promote a member');
select throws_like(
  $$update public.household_members set role = 'member' where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  '%Another admin%', 'an admin cannot change their own role, even with another admin');
select isnt_empty(
  $$delete from public.household_members where user_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' returning user_id$$,
  'the admin can remove a member');
select isnt_empty($$update public.households set name = 'Renamed household' returning id$$, 'the admin can rename the household');

-- Storage blocks direct deletes unless told otherwise; the policies are what is under test.
set local storage.allow_delete_query = 'true';
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('recipe-photos', 'admin-new.jpg')$$,
  'the admin can upload a recipe photo');
select isnt_empty($$update storage.objects set name = 'renamed.jpg' where id = '88888888-8888-4888-8888-888888888888' returning id$$, 'the admin can replace a photo');

-- The other admin now in the household can remove the photo; a member cannot.
select set_config('request.jwt.claims', '{"sub": "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "role": "authenticated"}', true);
select isnt_empty($$delete from storage.objects where id = '88888888-8888-4888-8888-888888888888' returning id$$, 'a second admin can delete a photo');

-- A photo nobody in the household uploaded (the import script, or someone since removed).
reset role;
insert into storage.objects (id, bucket_id, name, owner_id) values
  ('99999999-9999-4999-8999-999999999999', 'recipe-photos', 'script-photo.jpg', null);
set local role authenticated;
select isnt_empty($$delete from storage.objects where id = '99999999-9999-4999-8999-999999999999' returning id$$, 'an admin can delete a photo whoever uploaded it');

-- ---------------------------------------------------------------------------------
-- The household always keeps an admin
-- ---------------------------------------------------------------------------------
reset role;
delete from public.household_members
where household_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and user_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select throws_like(
  $$update public.household_members set role = 'member' where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  '%at least one admin%', 'the last admin cannot step down');
select throws_like(
  $$delete from public.household_members where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  '%at least one admin%', 'the last admin cannot leave');

reset role;
select lives_ok(
  $$delete from public.households where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'$$,
  'deleting a household removes its last admin with it');
select lives_ok(
  $$delete from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'deleting the last admin''s account still works');

select * from finish();

rollback;
