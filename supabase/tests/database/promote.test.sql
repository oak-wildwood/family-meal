-- promote_go_to and publishing a draft made from a go-to (20261208190000_promote_go_to.sql).
-- Run with `supabase test db`. Invented users and rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

--   aaaa  admin of the test household     dddd  member of it
--   bbbb  admin of a second household
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin-test@example.test'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'member-test@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'other-test@example.test');

insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Other household');

insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'member'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'admin');

insert into public.ingredients (id, household_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test dough'),
  ('11111111-1111-4111-8111-111111111112', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test cheese');

insert into public.go_tos (id, household_id, name, note) values
  ('33333333-3333-4333-8333-333333333333', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test pizza night', 'store dough'),
  ('33333333-3333-4333-8333-333333333334', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test soup night', null),
  ('33333333-3333-4333-8333-333333333335', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Other pizza night', null);
insert into public.go_to_ingredients (household_id, go_to_id, ingredient_id) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111112');

-- One cooked (history) and one queued pizza night, and one in the other household.
insert into public.plan_meals (id, household_id, go_to_id, position, cooked_at, archived_at) values
  ('44444444-4444-4444-8444-444444444441', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 1, now() - interval '9 days', now() - interval '8 days'),
  ('44444444-4444-4444-8444-444444444442', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 2, null, null),
  ('44444444-4444-4444-8444-444444444443', 'ffffffff-ffff-4fff-8fff-ffffffffffff', '33333333-3333-4333-8333-333333333335', 1, null, null);

-- anon and the wrong people ---------------------------------------------------------------
set local role anon;
select throws_ok($$select public.promote_go_to('33333333-3333-4333-8333-333333333333')$$, '42501', null,
  'anon cannot make a recipe from a go-to');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "role": "authenticated"}', true);
select throws_like($$select public.promote_go_to('33333333-3333-4333-8333-333333333333')$$, '%admin%',
  'a member cannot make a recipe from a go-to');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_like($$select public.promote_go_to('33333333-3333-4333-8333-333333333333')$$, 'No go-to%',
  'another household''s admin cannot see the go-to');

-- the admin -------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

create temp table promoted on commit drop as
  select public.promote_go_to('33333333-3333-4333-8333-333333333333') as id;
grant select on promoted to authenticated;

select is(
  (select source_kind || ' ' || (content->>'name') || ' / ' || (content->>'description')
   from public.recipe_drafts where id = (select id from promoted)),
  'go-to Test pizza night / store dough',
  'the draft starts from the go-to''s name and note');
select is(
  (select array_agg(i->>'item' order by i->>'item') from public.recipe_drafts d,
     jsonb_array_elements(d.content->'ingredients') i where d.id = (select id from promoted))::text,
  '{"test cheese","test dough"}',
  'the go-to''s grocery items become ingredient lines');
select is(
  (select count(*) from public.recipe_drafts d, jsonb_array_elements(d.content->'ingredients') i
   where d.id = (select id from promoted) and i->'confirmed' = 'false'::jsonb),
  2::bigint,
  'the lines have no amounts yet, so they wait to be confirmed');
select is(public.promote_go_to('33333333-3333-4333-8333-333333333333'), (select id from promoted),
  'making a recipe again reopens the same draft');
create temp table soup on commit drop as
  select public.promote_go_to('33333333-3333-4333-8333-333333333334') as id;
grant select on soup to authenticated;
select is(
  (select content->>'description' from public.recipe_drafts where id = (select id from soup)),
  '', 'a go-to with no note starts with an empty description');

-- Fill the draft in and publish it.
update public.recipe_drafts set content = content || '{
  "description": "A pizza made at home.", "servings": 4, "prepMinutes": 20, "cookMinutes": 12, "totalMinutes": 32,
  "steps": [{"text": "Stretch the dough, top it and bake it hot.", "original": null, "writtenByOwner": false}]
}'::jsonb || jsonb_build_object('ingredients', (
  select jsonb_agg(i || '{"confirmed": true}'::jsonb) from public.recipe_drafts d,
    jsonb_array_elements(d.content->'ingredients') i where d.id = (select id from promoted)))
where id = (select id from promoted);

select is(public.publish_draft((select id from promoted), 'test-pizza'), 'test-pizza', 'the draft publishes');

create temp table pizza on commit drop as select id from public.recipes where slug = 'test-pizza';
grant select on pizza to authenticated;

select is(
  (select count(*) from public.plan_meals where recipe_id = (select id from pizza) and go_to_id is null),
  2::bigint, 'the queued and the cooked pizza nights now point at the recipe');
select ok(
  exists (select 1 from public.plan_meals where id = '44444444-4444-4444-8444-444444444441'
          and cooked_at is not null and archived_at is not null),
  'history keeps when it was cooked');
select ok(exists (select 1 from public.idea_recipes where recipe_id = (select id from pizza)),
  'the recipe is on the Ideas shelf');
select is_empty($$select 1 from public.go_tos where id = '33333333-3333-4333-8333-333333333333'$$,
  'the go-to is gone');
select ok(exists (select 1 from public.go_tos where id = '33333333-3333-4333-8333-333333333334'),
  'other go-tos stay');
select is(
  (select published_recipe_id from public.recipe_drafts where id = (select id from promoted)),
  (select id from pizza), 'the draft records the recipe it published');

select throws_ok(
  $$insert into public.recipe_drafts (source_kind, go_to_id, content)
    values ('pasted', '33333333-3333-4333-8333-333333333334', '{}')$$,
  '23514', null, 'only a draft made from a go-to can name one');

-- A draft forged to name another household's go-to changes nothing there.
insert into public.recipe_drafts (id, source_kind, go_to_id, content) values
  ('d0000000-0000-4000-8000-0000000000ff', 'go-to', '33333333-3333-4333-8333-333333333335',
   '{"name": "Forged pizza", "description": "x", "servings": 1, "prepMinutes": 0, "cookMinutes": 0, "totalMinutes": 0,
     "tags": [], "notes": [], "imagePath": null,
     "ingredients": [{"item": "x", "ingredientName": "x", "confirmed": true, "original": "x"}],
     "steps": [{"text": "x", "original": null, "writtenByOwner": false}]}');
select lives_ok($$select public.publish_draft('d0000000-0000-4000-8000-0000000000ff', 'test-forged-pizza')$$,
  'a forged draft still publishes as a plain recipe');
reset role;
select is(
  (select go_to_id::text from public.plan_meals where id = '44444444-4444-4444-8444-444444444443')
    || ' ' || (select count(*) from public.go_tos where id = '33333333-3333-4333-8333-333333333335'),
  '33333333-3333-4333-8333-333333333335 1',
  'the other household''s go-to and its meal are untouched');

select * from finish();
rollback;
