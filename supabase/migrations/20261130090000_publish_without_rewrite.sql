-- Publishing no longer needs the description and steps rewritten (Oak, 2026-11-30): the
-- copied_text refusal is gone. publish_draft now refuses an empty description
-- (missing_description), an empty step (empty_step) and any ingredient line not yet
-- confirmed (unconfirmed_ingredient), matching draftProgress() in
-- src/app/drafts/draft-progress.ts. Everything else is as in 20261129110000_publish_draft.sql.
--
-- Refusal hints now: draft_not_found, already_published, bad_slug, slug_taken, missing_name,
-- no_ingredients, no_steps, missing_description, empty_step, missing_details,
-- unnamed_ingredient, unconfirmed_ingredient, invalid_value.

create or replace function public.publish_draft(p_draft_id uuid, p_slug text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.recipe_drafts;
  c jsonb;
  recipe_id uuid;
  bad integer;
begin
  select * into d from public.recipe_drafts where id = p_draft_id for update;
  if not found then
    raise exception 'No draft with that id' using hint = 'draft_not_found';
  end if;
  if d.published_recipe_id is not null or d.published_at is not null then
    raise exception 'This draft is already published' using hint = 'already_published';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug) > 80 then
    raise exception 'A link uses lowercase letters, numbers and single hyphens' using hint = 'bad_slug';
  end if;
  if exists (select 1 from public.recipes r where r.slug = p_slug) then
    raise exception 'That link is already taken' using hint = 'slug_taken';
  end if;

  c := d.content;
  if public.normalize_recipe_text(c->>'name') = '' then
    raise exception 'Add a name' using hint = 'missing_name';
  end if;
  -- coalesce: a missing key gives a null type, and a null condition would not raise.
  if coalesce(jsonb_typeof(c->'ingredients'), '') <> 'array' or jsonb_array_length(c->'ingredients') = 0 then
    raise exception 'Add an ingredient' using hint = 'no_ingredients';
  end if;
  if coalesce(jsonb_typeof(c->'steps'), '') <> 'array' or jsonb_array_length(c->'steps') = 0 then
    raise exception 'Add a step' using hint = 'no_steps';
  end if;

  -- Words in the description and every step. They may still be the source's words:
  -- rewriting is optional since 2026-11-30 (Oak), so only empty text is refused.
  if public.normalize_recipe_text(c->>'description') = '' then
    raise exception 'Add a description' using hint = 'missing_description';
  end if;
  select count(*) into bad
  from jsonb_array_elements(c->'steps') s
  where public.normalize_recipe_text(s->>'text') = '';
  if bad > 0 then
    raise exception 'Add words to %', case when bad = 1 then '1 empty step' else bad || ' empty steps' end
      using hint = 'empty_step';
  end if;

  -- Details AnyList shows, and recipe:check requires (Oak's call on #61).
  -- Whole numbers only, as draftProgress() counts them: servings 1 or more, times 0 or more.
  if not (
    public.is_whole_number_at_least(c->'servings', 1)
    and public.is_whole_number_at_least(c->'prepMinutes', 0)
    and public.is_whole_number_at_least(c->'cookMinutes', 0)
    and public.is_whole_number_at_least(c->'totalMinutes', 0)
  ) then
    raise exception 'Add servings and the prep, cook and total times' using hint = 'missing_details';
  end if;

  select count(*) into bad
  from jsonb_array_elements(c->'ingredients') i
  where btrim(coalesce(i->>'ingredientName', '')) = '' or btrim(coalesce(i->>'item', '')) = '';
  if bad > 0 then
    raise exception '% a name', case when bad = 1 then '1 ingredient needs' else bad || ' ingredients need' end
      using hint = 'unnamed_ingredient';
  end if;

  -- Every ingredient line confirmed: its split and standard name feed the shopping list.
  select count(*) into bad
  from jsonb_array_elements(c->'ingredients') i
  where coalesce(i->'confirmed', 'false'::jsonb) <> 'true'::jsonb;
  if bad > 0 then
    raise exception 'Confirm %', case when bad = 1 then '1 ingredient' else bad || ' ingredients' end
      using hint = 'unconfirmed_ingredient';
  end if;

  -- New standard names join the owner's list; existing ones are reused.
  insert into public.ingredients (name)
  select distinct lower(btrim(i->>'ingredientName'))
  from jsonb_array_elements(c->'ingredients') i
  on conflict (owner_id, name) do nothing;

  insert into public.recipes (
    slug, name, description, servings, prep_minutes, cook_minutes, total_minutes,
    category, tags, image_path, based_on, notes
  ) values (
    p_slug,
    btrim(c->>'name'),
    btrim(c->>'description'),
    (c->>'servings')::integer,
    (c->>'prepMinutes')::integer,
    (c->>'cookMinutes')::integer,
    (c->>'totalMinutes')::integer,
    nullif(btrim(coalesce(c->>'category', '')), ''),
    coalesce(array(select jsonb_array_elements_text(c->'tags')), '{}'),
    nullif(c->>'imagePath', ''),
    d.based_on,
    coalesce(array(select jsonb_array_elements_text(c->'notes')), '{}')
  )
  returning id into recipe_id;

  insert into public.recipe_ingredients (recipe_id, position, qty, unit, item, group_name, ingredient_id)
  select recipe_id, i.n, (i.v->>'qty')::numeric, nullif(btrim(coalesce(i.v->>'unit', '')), ''),
         btrim(i.v->>'item'), nullif(btrim(coalesce(i.v->>'group', '')), ''), ing.id
  from jsonb_array_elements(c->'ingredients') with ordinality as i(v, n)
  join public.ingredients ing
    on ing.owner_id = (select auth.uid()) and ing.name = lower(btrim(i.v->>'ingredientName'));

  insert into public.recipe_steps (recipe_id, position, title, text, timer_minutes)
  select recipe_id, s.n, nullif(btrim(coalesce(s.v->>'title', '')), ''), btrim(s.v->>'text'),
         (s.v->>'timerMinutes')::integer
  from jsonb_array_elements(c->'steps') with ordinality as s(v, n);

  update public.recipe_drafts
  set published_recipe_id = recipe_id, published_at = now()
  where id = d.id;

  return p_slug;
exception
  -- Two publishes racing for one slug: the second loses here instead of with a raw error.
  when unique_violation then
    raise exception 'That link is already taken' using hint = 'slug_taken';
  -- A value a table refuses (a quantity of 0, a timer of 0, a word where a number goes).
  -- Retrying won't help, so say what the database said instead of "try again".
  when check_violation or invalid_text_representation or numeric_value_out_of_range
    or not_null_violation then
    raise exception 'A number on the draft isn''t valid. Check quantities and timers for zeros.'
      using hint = 'invalid_value', detail = sqlerrm;
end;
$$;
