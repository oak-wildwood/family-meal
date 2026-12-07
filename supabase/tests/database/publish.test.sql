-- publish_draft and slug_available (#67). Run with `supabase test db`.
--
-- Invented users and rows, inside a transaction that rolls back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(37);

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

insert into public.ingredients (household_id, name) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'test lentils');

insert into public.recipes (household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'taken-soup', 'Taken Soup', 'Already here.', 2, 1, 1, 2);

-- A draft ready to publish: rewritten text, every detail, confirmed lines.
insert into public.recipe_drafts (id, owner_id, source_kind, source_url, based_on, original, content) values
  ('d0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'site',
   'https://recipes.example.test/soup', 'https://recipes.example.test/soup',
   '{"description": "A copied description.", "steps": ["Copied step one.", "Copied step two."]}',
   '{"name": "Test Lentil Soup", "description": "My own words about this soup.",
     "servings": 4, "prepMinutes": 10, "cookMinutes": 30, "totalMinutes": 40,
     "category": "Soup", "tags": ["vegetarian"], "imagePath": null, "notes": ["Thickens overnight."],
     "ingredients": [
       {"qty": 1.5, "unit": "cups", "item": "test lentils, rinsed", "ingredientName": "test lentils", "confirmed": true, "original": "x"},
       {"item": "Salt, to taste", "ingredientName": "Test Salt ", "confirmed": true, "original": "x", "group": "To finish"}
     ],
     "steps": [
       {"title": "Start", "text": "Rinse the lentils well.", "original": "Copied step one.", "writtenByOwner": false},
       {"text": "Simmer until soft.", "original": "Copied step two.", "writtenByOwner": false, "timerMinutes": 30}
     ]}');

-- Copies of it with one thing wrong each.
insert into public.recipe_drafts (id, owner_id, source_kind, source_url, based_on, original, content)
select v.id::uuid, d.owner_id, v.kind, null, d.based_on, d.original, d.content || v.patch::jsonb
from public.recipe_drafts d,
  (values
    ('d0000000-0000-4000-8000-000000000002', 'site', '{"description": "a copied   DESCRIPTION"}'),
    ('d0000000-0000-4000-8000-000000000003', 'site', '{"steps": [{"text": "Copied step two", "writtenByOwner": false}]}'),
    ('d0000000-0000-4000-8000-000000000004', 'site', '{"steps": [{"text": "Copied step one.", "writtenByOwner": true}]}'),
    ('d0000000-0000-4000-8000-000000000005', 'claude-card', '{"steps": [{"text": "Copied step one.", "writtenByOwner": true}]}'),
    ('d0000000-0000-4000-8000-000000000006', 'site', '{"cookMinutes": null}'),
    ('d0000000-0000-4000-8000-000000000007', 'site', '{"ingredients": [{"item": "x", "ingredientName": null}]}'),
    ('d0000000-0000-4000-8000-000000000008', 'site', '{"steps": []}'),
    ('d0000000-0000-4000-8000-000000000009', 'site', '{"category": null, "tags": []}'),
    ('d0000000-0000-4000-8000-000000000010', 'site', '{"name": "  "}'),
    ('d0000000-0000-4000-8000-000000000011', 'site', '{"ingredients": []}'),
    ('d0000000-0000-4000-8000-000000000012', 'site', '{"steps": [{"text": "  ", "writtenByOwner": false}]}'),
    ('d0000000-0000-4000-8000-000000000013', 'site', '{"prepMinutes": -5}'),
    ('d0000000-0000-4000-8000-000000000014', 'site', '{"servings": 2.5}'),
    ('d0000000-0000-4000-8000-000000000017', 'site',
     '{"ingredients": [{"qty": 0, "item": "test lentils", "ingredientName": "test lentils", "confirmed": true}]}'),
    ('d0000000-0000-4000-8000-000000000018', 'site',
     '{"ingredients": [{"item": "test lentils", "ingredientName": "test lentils", "confirmed": false}]}'),
    ('d0000000-0000-4000-8000-000000000019', 'site', '{"description": "  "}')
  ) as v(id, kind, patch)
where d.id = 'd0000000-0000-4000-8000-000000000001'
union all
select v.id::uuid, d.owner_id, 'site', null, d.based_on, d.original, d.content - v.drop
from public.recipe_drafts d,
  (values
    ('d0000000-0000-4000-8000-000000000015', 'ingredients'),
    ('d0000000-0000-4000-8000-000000000016', 'steps')
  ) as v(id, drop)
where d.id = 'd0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------------
-- Anonymous client: can't call either function.
-- ---------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select public.publish_draft('d0000000-0000-4000-8000-000000000001', 'x')$$,
  '42501', null, 'anon cannot publish');
select throws_ok($$select public.slug_available('x')$$, '42501', null, 'anon cannot check slugs');

-- ---------------------------------------------------------------------------------
-- Another signed-in account: can't see the owner's draft, so can't publish it.
-- ---------------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000001', 'stolen-soup')$$,
  'No draft with that id', 'another account cannot publish the owner''s draft');

-- ---------------------------------------------------------------------------------
-- The owner
-- ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select ok(public.slug_available('test-lentil-soup'), 'a free slug is available');
select ok(not public.slug_available('taken-soup'), 'a taken slug is not');
select ok(not public.slug_available('Bad Slug'), 'a malformed slug is not');

select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000001', 'taken-soup')$$,
  'That link is already taken', 'a taken slug is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000001', 'Test Soup')$$,
  'A link uses%', 'a malformed slug is refused');
-- Rewriting is optional since 2026-11-30: the source's words publish.
select is(public.publish_draft('d0000000-0000-4000-8000-000000000002', 'two'), 'two',
  'a copied description publishes');
select is(public.publish_draft('d0000000-0000-4000-8000-000000000003', 'three'), 'three',
  'a copied step publishes');
select is(public.publish_draft('d0000000-0000-4000-8000-000000000004', 'four'), 'four',
  'a copied step marked "I wrote this myself" publishes on a site import');
select is(public.publish_draft('d0000000-0000-4000-8000-000000000005', 'five'), 'five',
  'a copied step marked "I wrote this myself" publishes on a Claude card');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000006', 'six')$$,
  'Add servings%', 'a missing time is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000007', 'seven')$$,
  '1 ingredient needs a name', 'a line with no standard name is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000008', 'eight')$$,
  'Add a step', 'a draft with no steps is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000010', 'ten')$$,
  'Add a name', 'a blank name is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000011', 'eleven')$$,
  'Add an ingredient', 'a draft with no ingredients is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000015', 'fifteen')$$,
  'Add an ingredient', 'a draft with no ingredients key is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000016', 'sixteen')$$,
  'Add a step', 'a draft with no steps key is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000012', 'twelve')$$,
  'Add words to 1 empty step', 'an empty step is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000019', 'nineteen')$$,
  'Add a description', 'an empty description is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000018', 'eighteen')$$,
  'Confirm 1 ingredient', 'an unconfirmed ingredient line is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000013', 'thirteen')$$,
  'Add servings%', 'a negative time is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000014', 'fourteen')$$,
  'Add servings%', 'a fractional servings is refused');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000017', 'seventeen')$$,
  'A number on the draft isn''t valid%', 'a value a table refuses says so, not "try again"');
select is(public.publish_draft('d0000000-0000-4000-8000-000000000009', 'nine'), 'nine',
  'category and tags are optional');

-- The happy path.
select is(public.publish_draft('d0000000-0000-4000-8000-000000000001', 'test-lentil-soup'), 'test-lentil-soup',
  'a ready draft publishes');
select results_eq(
  $$select name, description, servings, prep_minutes, cook_minutes, total_minutes, category, tags, based_on, notes
    from public.recipes where slug = 'test-lentil-soup'$$,
  $$values ('Test Lentil Soup', 'My own words about this soup.', 4, 10, 30, 40, 'Soup', array['vegetarian'],
            'https://recipes.example.test/soup', array['Thickens overnight.'])$$,
  'the recipe has the draft''s details and credits the source');
select results_eq(
  $$select ri.position, ri.qty, ri.unit, ri.item, ri.group_name, i.name
    from public.recipe_ingredients ri
    join public.recipes r on r.id = ri.recipe_id
    join public.ingredients i on i.id = ri.ingredient_id
    where r.slug = 'test-lentil-soup' order by ri.position$$,
  $$values (1, 1.5::numeric, 'cups', 'test lentils, rinsed', null::text, 'test lentils'),
           (2, null::numeric, null::text, 'Salt, to taste', 'To finish', 'test salt')$$,
  'the lines keep their order and point at standard names');
select is((select count(*) from public.ingredients where name = 'test lentils'), 1::bigint,
  'an existing standard name is reused');
select results_eq(
  $$select s.position, s.title, s.text, s.timer_minutes from public.recipe_steps s
    join public.recipes r on r.id = s.recipe_id where r.slug = 'test-lentil-soup' order by s.position$$,
  $$values (1, 'Start', 'Rinse the lentils well.', null::integer), (2, null::text, 'Simmer until soft.', 30)$$,
  'the steps keep their order, titles and timers');
select isnt(
  (select published_at from public.recipe_drafts where id = 'd0000000-0000-4000-8000-000000000001'), null,
  'the draft is marked published');
select is(
  (select r.slug from public.recipe_drafts d join public.recipes r on r.id = d.published_recipe_id
   where d.id = 'd0000000-0000-4000-8000-000000000001'),
  'test-lentil-soup', 'the draft points at its recipe');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000001', 'again')$$,
  'This draft is already published', 'a draft publishes once');
select ok(not public.slug_available('test-lentil-soup'), 'the new slug is taken now');
select throws_like($$select public.publish_draft('d0000000-0000-4000-8000-000000000099', 'x')$$,
  'No draft with that id', 'an unknown draft is refused');

-- A refused publish leaves nothing behind.
select is((select count(*) from public.recipes where slug in ('six', 'seven', 'eight', 'ten', 'eleven', 'twelve',
                   'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen')),
  0::bigint, 'refused publishes write no recipe');

select * from finish();

rollback;
