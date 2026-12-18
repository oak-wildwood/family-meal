-- Remembered sizes (20261218100000_remembered_scales.sql): each person reads and writes only
-- their own recipe sizes, the public none, and a planned meal keeps one size. Run with
-- `supabase test db`.
--
-- Invented users and rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-test@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'member-test@example.test');
insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household');
insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'member');
insert into public.recipes (id, household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes) values
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test-chili',
   'Test Chili', 'Chili.', 6, 10, 40, 50);
insert into public.recipe_scales (user_id, recipe_id, factor) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 2);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

insert into public.recipe_scales (recipe_id, quarts) values ('22222222-2222-4222-8222-222222222222', 3);
select is((select quarts from public.recipe_scales), 3::numeric,
  'a person sees only their own size, saved under their id');
select throws_ok(
  $$insert into public.recipe_scales (user_id, recipe_id, factor)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 0.5)
    on conflict (user_id, recipe_id) do update set factor = excluded.factor$$,
  '42501', null, 'nobody saves a size for someone else');
update public.recipe_scales set factor = 9 where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
delete from public.recipe_scales where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select throws_ok(
  $$insert into public.recipe_scales (recipe_id, factor, quarts) values ('22222222-2222-4222-8222-222222222222', 2, 3)$$,
  '23514', null, 'a size is a factor or a pot, not both');
select throws_ok(
  $$update public.recipe_scales set quarts = null$$,
  '23514', null, 'and not neither');

insert into public.plan_meals (id, recipe_id, scale_quarts) values
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 3);
select is((select scale_quarts from public.plan_meals), 3::numeric, 'a planned meal keeps its pot size');
select throws_ok(
  $$update public.plan_meals set scale_factor = 2$$,
  '23514', null, 'a planned meal has one size, not two');
select throws_ok(
  $$update public.plan_meals set scale_quarts = null, scale_factor = 0$$,
  '23514', null, 'a factor is above 0');

set local role anon;
select throws_ok($$select * from public.recipe_scales$$, '42501', null, 'the public reads no sizes');

reset role;
select is(
  (select factor from public.recipe_scales where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  2::numeric, 'another person''s size is untouched by an update or delete');
select is((select count(*)::int from public.recipe_scales), 2, 'each person has their own row');

select * from finish();
rollback;
