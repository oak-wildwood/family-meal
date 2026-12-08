-- The plan, Ideas, go-tos and the grocery list (20261208090000_meal_planning.sql). Run with
-- `supabase test db`. Members and admins of a household read and write all of it; anon,
-- non-members and other households get nothing. Invented rows in a rolled-back transaction.

begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

--   aaaa  admin of the test household     dddd  member of it
--   bbbb  admin of a second household      eeee  signed in, in no household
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

insert into public.ingredients (id, household_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test wontons'),
  ('77777777-7777-4777-8777-777777777777', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'other wontons');

insert into public.recipes (id, household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes) values
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
   'test-chili', 'Test Chili', 'A made-up recipe for tests.', 4, 5, 20, 25);

insert into public.go_tos (id, household_id, name) values
  ('33333333-3333-4333-8333-333333333333', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test pizza night');

insert into public.plan_meals (id, household_id, recipe_id, position) values
  ('44444444-4444-4444-8444-444444444441', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222', 1);
insert into public.plan_meals (id, household_id, go_to_id, position) values
  ('44444444-4444-4444-8444-444444444442', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 2);

insert into public.grocery_items (household_id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test bagels');

-- anon --------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

select throws_ok($$select 1 from public.go_tos$$, '42501', null, 'anon cannot read go-tos');
select throws_ok($$select 1 from public.idea_recipes$$, '42501', null, 'anon cannot read Ideas');
select throws_ok($$select 1 from public.grocery_items$$, '42501', null, 'anon cannot read the grocery list');
select throws_ok($$select public.set_plan_order(array[]::uuid[])$$, '42501', null, 'anon cannot reorder the plan');

-- a signed-in non-member ---------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "role": "authenticated"}', true);

select is_empty($$select 1 from public.go_tos$$, 'a non-member sees no go-tos');
select is_empty($$select 1 from public.grocery_items$$, 'a non-member sees no grocery list');
select throws_ok(
  $$insert into public.go_tos (household_id, name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Sneaky')$$,
  '42501', null, 'a non-member cannot add a go-to');
select lives_ok(
  $$select public.set_plan_order(array['44444444-4444-4444-8444-444444444442', '44444444-4444-4444-8444-444444444441']::uuid[])$$,
  'reordering rows you cannot see does nothing and raises nothing');

-- a member ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "role": "authenticated"}', true);

select is(
  (select array_agg(id order by position) from public.plan_meals)::text,
  '{44444444-4444-4444-8444-444444444441,44444444-4444-4444-8444-444444444442}',
  'the non-member''s reorder changed nothing');
select is((select count(*) from public.go_tos), 1::bigint, 'a member reads go-tos');
select lives_ok(
  $$insert into public.go_tos (name, note) values ('Test breakfast for dinner', 'eggs and toast')$$,
  'a member can add a go-to (household defaults to theirs)');
select throws_ok(
  $$insert into public.go_tos (name) values ('test pizza NIGHT')$$,
  '23505', null, 'go-to names are unique in a household, ignoring case');
select lives_ok(
  $$insert into public.go_to_ingredients (go_to_id, ingredient_id)
    values ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111')$$,
  'a member can say what a go-to needs');
select throws_ok(
  $$insert into public.go_to_ingredients (go_to_id, ingredient_id)
    values ('33333333-3333-4333-8333-333333333333', '77777777-7777-4777-8777-777777777777')$$,
  '42501', null, 'a go-to item cannot be another household''s ingredient');
select lives_ok(
  $$insert into public.idea_recipes (recipe_id) values ('22222222-2222-4222-8222-222222222222')$$,
  'a member can put a recipe on the Ideas shelf');
select lives_ok(
  $$select public.set_plan_order(array['44444444-4444-4444-8444-444444444442', '44444444-4444-4444-8444-444444444441']::uuid[])$$,
  'a member can reorder the plan');
select is(
  (select array_agg(id order by position) from public.plan_meals)::text,
  '{44444444-4444-4444-8444-444444444442,44444444-4444-4444-8444-444444444441}',
  'set_plan_order puts the queue in the order given');
select isnt_empty(
  $$update public.plan_meals set cooked_at = now(), has_leftovers = true, leftover_servings = 3
    where id = '44444444-4444-4444-8444-444444444441' returning id$$,
  'a member can mark a meal cooked with leftovers');
select throws_ok(
  $$update public.plan_meals set archived_at = now() where id = '44444444-4444-4444-8444-444444444442'$$,
  '23514', null, 'only a cooked meal can roll into history');
select throws_ok(
  $$insert into public.plan_meals (recipe_id, go_to_id)
    values ('22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333')$$,
  '23514', null, 'a planned meal is a recipe or a go-to, not both');
select lives_ok(
  $$insert into public.grocery_items (name, ingredient_id) values ('test wontons', '11111111-1111-4111-8111-111111111111')$$,
  'a member can add a standard item to the grocery list');
select throws_ok(
  $$insert into public.grocery_items (name) values ('TEST BAGELS')$$,
  '23505', null, 'a hand-added item is on the list once, ignoring case');
select isnt_empty($$update public.grocery_items set ticked_at = now() returning id$$, 'a member can tick items');
select isnt_empty($$delete from public.grocery_items where ticked_at is not null returning id$$, 'a member can clear ticked items');

-- the other household's admin -----------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);

select is_empty($$select 1 from public.plan_meals$$, 'another household sees none of this plan');
select is_empty($$select 1 from public.idea_recipes$$, 'another household sees none of these Ideas');
select throws_ok(
  $$insert into public.plan_meals (household_id, recipe_id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222')$$,
  '42501', null, 'another household cannot add to this plan');
select throws_ok(
  $$insert into public.plan_meals (go_to_id) values ('33333333-3333-4333-8333-333333333333')$$,
  '23503', null, 'a planned go-to cannot be another household''s');
select throws_ok(
  $$insert into public.grocery_items (name, ingredient_id) values ('x', '11111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'a grocery item cannot be another household''s ingredient');

select * from finish();
rollback;
