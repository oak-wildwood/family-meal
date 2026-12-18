-- Scaling fields (20261218090000_recipe_scaling.sql): an ingredient line's key and scale rule
-- and a recipe's vessel survive an edit and a publish. Run with `supabase test db`.
--
-- Invented users and rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-test@example.test');
insert into public.households (id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Test household');
insert into public.household_members (household_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin');
insert into public.ingredients (id, household_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test beans'),
  ('11111111-1111-4111-8111-111111111112', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test broth'),
  ('11111111-1111-4111-8111-111111111113', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test bay leaf');

insert into public.recipes (id, household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes, vessel) values
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test-beans',
   'Test Beans', 'Beans.', 4, 5, 30, 35, '{"kind": "pressure-cooker", "quarts": 6}');
insert into public.recipe_ingredients (recipe_id, position, qty, unit, item, ingredient_id, key, scale, scale_min) values
  ('22222222-2222-4222-8222-222222222222', 1, 1, 'pound', 'test beans', '11111111-1111-4111-8111-111111111111', 'beans', null, null),
  ('22222222-2222-4222-8222-222222222222', 2, 1, 'cup', 'test broth', '11111111-1111-4111-8111-111111111112', 'broth', null, 0.75),
  ('22222222-2222-4222-8222-222222222222', 3, 1, null, 'test bay leaf', '11111111-1111-4111-8111-111111111113', null, 'whole', null);
insert into public.recipe_steps (recipe_id, position, text) values
  ('22222222-2222-4222-8222-222222222222', 1, 'Add {beans} of beans and {broth} of broth.');

-- ---------------------------------------------------------------------------------
-- What the table refuses
-- ---------------------------------------------------------------------------------
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id, key)
    values ('22222222-2222-4222-8222-222222222222', 4, 'x', '11111111-1111-4111-8111-111111111111', 'beans')$$,
  '23505', null, 'two lines of one recipe cannot share a key');
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id, key)
    values ('22222222-2222-4222-8222-222222222222', 4, 'x', '11111111-1111-4111-8111-111111111111', 'Bad Key')$$,
  '23514', null, 'a key is lowercase letters, numbers and hyphens');
select throws_ok(
  $$insert into public.recipe_ingredients (recipe_id, position, item, ingredient_id, scale, scale_min)
    values ('22222222-2222-4222-8222-222222222222', 4, 'x', '11111111-1111-4111-8111-111111111111', 'whole', 1)$$,
  '23514', null, 'a line has one scale rule');
select throws_ok(
  $$update public.recipes set vessel = '{"kind": "pressure-cooker", "quarts": 0}' where slug = 'test-beans'$$,
  '23514', null, 'a pot has a size');

-- ---------------------------------------------------------------------------------
-- Edit and publish
-- ---------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

create temporary table edit_draft on commit drop as select public.edit_recipe('test-beans') as id;
grant select on edit_draft to authenticated;

select is(
  (select content->'vessel' from public.recipe_drafts where id = (select id from edit_draft)),
  '{"kind": "pressure-cooker", "quarts": 6}'::jsonb, 'the draft has the recipe''s pot');
select is(
  (select jsonb_agg(jsonb_build_object('key', l->'key', 'scale', l->'scale'))
   from public.recipe_drafts d, jsonb_array_elements(d.content->'ingredients') l
   where d.id = (select id from edit_draft)),
  '[{"key": "beans", "scale": null}, {"key": "broth", "scale": {"min": 0.75}}, {"key": null, "scale": "whole"}]'::jsonb,
  'the draft''s lines have their keys and scale rules');

-- Two lines with one key are refused with a hint the app can show.
update public.recipe_drafts
set content = jsonb_set(content, '{ingredients,2,key}', '"beans"')
where id = (select id from edit_draft);
select throws_like(
  $$select public.publish_draft((select id from edit_draft), 'test-beans')$$,
  '%share a step name%', 'two lines with one key cannot publish');

-- A malformed key or rule gets its own message, not the table's "number isn't valid".
update public.recipe_drafts
set content = jsonb_set(content, '{ingredients,2,key}', '"Bay Leaf"')
where id = (select id from edit_draft);
select throws_like(
  $$select public.publish_draft((select id from edit_draft), 'test-beans')$$,
  '%step name or scale rule%', 'a key with capitals and spaces cannot publish');
update public.recipe_drafts
set content = jsonb_set(content, '{ingredients,2}', (content->'ingredients'->2) || '{"key": "bay", "scale": "double"}')
where id = (select id from edit_draft);
select throws_like(
  $$select public.publish_draft((select id from edit_draft), 'test-beans')$$,
  '%step name or scale rule%', 'an unknown scale word cannot publish');
update public.recipe_drafts
set content = jsonb_set(content, '{ingredients,2,scale}', '"whole"')
where id = (select id from edit_draft);

update public.recipe_drafts
set content = jsonb_set(
  jsonb_set(content, '{ingredients,2,key}', '"bay"'),
  '{vessel}', '{"kind": "pan", "size": " 9x13 "}')
where id = (select id from edit_draft);
select is(public.publish_draft((select id from edit_draft), 'test-beans'), 'test-beans', 'the edit publishes');

reset role;
select is((select vessel from public.recipes where slug = 'test-beans'),
  '{"kind": "pan", "size": "9x13"}'::jsonb, 'the recipe takes the new vessel, trimmed');
select is(
  (select array_agg(coalesce(key, '-') order by position) from public.recipe_ingredients
   where recipe_id = '22222222-2222-4222-8222-222222222222'),
  array['beans', 'broth', 'bay'], 'the lines keep their keys');
select is(
  (select array_agg(coalesce(scale, '-') || '/' || coalesce(scale_min::text, '-') order by position)
   from public.recipe_ingredients where recipe_id = '22222222-2222-4222-8222-222222222222'),
  array['-/-', '-/0.75', 'whole/-'], 'the lines keep their scale rules');
select is(public.draft_vessel('{"kind": "pan", "size": "  "}'), null, 'an empty pan size is no vessel');

select * from finish();
rollback;
