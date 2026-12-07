-- edit_recipe and publishing an edit over the same recipe (#28). Run with `supabase test db`.
--
-- Invented users and rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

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

insert into public.ingredients (id, household_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test lentils');

insert into public.recipes (id, household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes, tags, based_on) values
  ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test-soup',
   'Test Soup', 'A soup.', 2, 5, 20, 25, '{soup}', 'https://recipes.example.test/soup');
insert into public.recipe_ingredients (recipe_id, position, qty, unit, item, group_name, ingredient_id) values
  ('22222222-2222-4222-8222-222222222222', 1, 1.5, 'cups', 'test lentils, rinsed', null, '11111111-1111-4111-8111-111111111111');
insert into public.recipe_steps (recipe_id, position, title, text, timer_minutes) values
  ('22222222-2222-4222-8222-222222222222', 1, 'Start', 'Rinse the lentils.', null),
  ('22222222-2222-4222-8222-222222222222', 2, null, 'Simmer until soft.', 20);

-- ---------------------------------------------------------------------------------
-- Anonymous client and another account
-- ---------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select public.edit_recipe('test-soup')$$, '42501', null, 'anon cannot open a recipe for editing');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_like($$select public.edit_recipe('test-soup')$$, '%admin%', 'another household''s admin cannot edit the recipe');

-- A draft forged to point at the owner's recipe can't publish over it.
insert into public.recipe_drafts (id, source_kind, edits_recipe_id, content) values
  ('d0000000-0000-4000-8000-0000000000ff', 'recipe', '22222222-2222-4222-8222-222222222222',
   '{"name": "Hijacked", "description": "x", "servings": 1, "prepMinutes": 0, "cookMinutes": 0, "totalMinutes": 0,
     "tags": [], "notes": [], "imagePath": null,
     "ingredients": [{"item": "x", "ingredientName": "x", "confirmed": true, "original": "x"}],
     "steps": [{"text": "x", "original": null, "writtenByOwner": false}]}');
select throws_like(
  $$select public.publish_draft('d0000000-0000-4000-8000-0000000000ff', 'test-soup')$$,
  '%admin%', 'another household''s admin cannot publish a forged edit over the recipe');
reset role;
select is(
  (select name || ' ' || (select count(*) from public.recipe_steps where recipe_id = r.id)
     || ' ' || (select count(*) from public.recipe_ingredients where recipe_id = r.id)
   from public.recipes r where r.id = '22222222-2222-4222-8222-222222222222'),
  'Test Soup 2 1', 'the recipe, its steps and its lines are untouched');
set local role authenticated;

-- ---------------------------------------------------------------------------------
-- The owner
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select throws_like($$select public.edit_recipe('no-such-soup')$$, 'No recipe%', 'a missing slug is refused');

create temporary table edit_draft on commit drop as select public.edit_recipe('test-soup') as id;
grant select on edit_draft to authenticated;

select is(public.edit_recipe('test-soup'), (select id from edit_draft), 'Edit again reopens the open edit');
select is(
  (select source_kind || ' ' || edits_recipe_id from public.recipe_drafts where id = (select id from edit_draft)),
  'recipe 22222222-2222-4222-8222-222222222222', 'the draft is an edit of the recipe');
select is(
  (select content->'ingredients'->0 from public.recipe_drafts where id = (select id from edit_draft)),
  '{"qty": 1.5, "unit": "cups", "item": "test lentils, rinsed", "original": "1.5 cups test lentils, rinsed",
    "confirmed": true, "ingredientName": "test lentils"}'::jsonb,
  'ingredient lines arrive split, named and confirmed');
select is(
  (select content->'steps' from public.recipe_drafts where id = (select id from edit_draft)),
  '[{"title": "Start", "text": "Rinse the lentils.", "original": null, "writtenByOwner": false},
    {"text": "Simmer until soft.", "timerMinutes": 20, "original": null, "writtenByOwner": false}]'::jsonb,
  'steps arrive in order with their titles and timers');

update public.recipe_drafts
set content = content
  || '{"name": "Better Test Soup", "servings": 4, "imagePath": "uploads/test-photo.jpg"}'::jsonb
  || jsonb_build_object('steps', '[{"text": "Simmer it all.", "original": null, "writtenByOwner": false}]'::jsonb)
where id = (select id from edit_draft);

select throws_like(
  $$select public.publish_draft((select id from edit_draft), 'a-new-link')$$,
  '%keeps the recipe''s link%', 'an edit cannot change the link');
select is(public.publish_draft((select id from edit_draft), 'test-soup'), 'test-soup', 'publishing an edit returns the same link');

select is((select name from public.recipes where slug = 'test-soup'), 'Better Test Soup', 'the recipe takes the new name');
select is((select servings from public.recipes where slug = 'test-soup'), 4, 'the recipe takes the new servings');
select is((select image_path from public.recipes where slug = 'test-soup'), 'uploads/test-photo.jpg', 'the recipe takes the photo added in the edit');
select is(
  (select id from public.recipes where slug = 'test-soup'),
  '22222222-2222-4222-8222-222222222222'::uuid, 'it is the same recipe, not a copy');
select is((select count(*)::int from public.recipes where name like '%Test Soup'), 1, 'no second recipe was made');
select is(
  (select array_agg(text order by position) from public.recipe_steps where recipe_id = '22222222-2222-4222-8222-222222222222'),
  array['Simmer it all.'], 'the steps are replaced whole');
select is(
  (select count(*)::int from public.recipe_ingredients where recipe_id = '22222222-2222-4222-8222-222222222222'),
  1, 'the ingredient lines are written again, not doubled');
select isnt(public.edit_recipe('test-soup'), (select id from edit_draft), 'after publishing, Edit starts a fresh draft');

-- Signed in but in no household: neither opens nor publishes anything.
select set_config('request.jwt.claims', '{"sub": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "role": "authenticated"}', true);
select throws_like($$select public.edit_recipe('test-soup')$$, '%admin%', 'a non-member cannot edit a recipe');
select throws_like(
  $$select public.publish_draft((select id from edit_draft), 'test-soup')$$,
  'Only an admin can publish', 'a non-member cannot publish');

select * from finish();
rollback;
