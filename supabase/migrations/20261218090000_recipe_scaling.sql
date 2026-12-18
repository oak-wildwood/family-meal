-- Recipe scaling (thread "Scale recipes intelligently", 2026-12-18). Three optional fields
-- that src/shared/recipes/scaling/ reads; a recipe without them scales plainly.
--
-- - recipe_ingredients.key: names a line for amounts in steps. A step writes {butter} or
--   {butter*1/2} and shows that line's amount, so steps can't drift from the list.
-- - recipe_ingredients.scale / scale_min: how the line scales. Null is linear; 'whole' rounds
--   to a whole count; 'fixed' never changes; scale_min keeps it from dropping below a floor.
-- - recipes.vessel: the pan or pressure cooker it's made in, as the TypeScript Vessel type.
--
-- edit_recipe and publish_draft carry them between a recipe and its draft. Both are copies of
-- 20261207090000_households_and_roles.sql with the new fields added; publish_draft also
-- refuses two lines with one key (hint duplicate_key) and a malformed key or rule
-- (hint invalid_scaling).

alter table public.recipe_ingredients
  add column key text check (key ~ '^[a-z][a-z0-9-]*$'),
  add column scale text check (scale in ('whole', 'fixed')),
  add column scale_min numeric check (scale_min > 0),
  add constraint recipe_ingredients_one_rule check (scale is null or scale_min is null);

create unique index recipe_ingredients_key_idx
  on public.recipe_ingredients (recipe_id, key) where key is not null;

alter table public.recipes
  add column vessel jsonb check (
    vessel is null
    or (vessel->>'kind' = 'pan' and jsonb_typeof(vessel->'size') = 'string')
    or (vessel->>'kind' = 'pressure-cooker' and jsonb_typeof(vessel->'quarts') = 'number'
        and (vessel->>'quarts')::numeric > 0)
  );

-- A draft's vessel as the column stores it: an empty or unknown one is no vessel.
create function public.draft_vessel(v jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when v->>'kind' = 'pan' and btrim(coalesce(v->>'size', '')) <> ''
      then jsonb_build_object('kind', 'pan', 'size', btrim(v->>'size'))
    when v->>'kind' = 'pressure-cooker' and jsonb_typeof(v->'quarts') = 'number'
      then jsonb_build_object('kind', 'pressure-cooker', 'quarts', v->'quarts')
  end;
$$;

create or replace function public.edit_recipe(p_slug text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recipes;
  v_draft_id uuid;
begin
  select * into r from public.recipes where slug = p_slug;
  if not found then
    raise exception 'No recipe at that link' using hint = 'recipe_not_found';
  end if;
  if not public.is_household_admin(r.household_id) then
    raise exception 'Only an admin can edit a recipe' using hint = 'not_admin';
  end if;

  select id into v_draft_id from public.recipe_drafts
  where owner_id = (select auth.uid()) and edits_recipe_id = r.id and published_at is null;
  if found then
    return v_draft_id;
  end if;

  insert into public.recipe_drafts (source_kind, based_on, edits_recipe_id, original, content)
  values (
    'recipe',
    r.based_on,
    r.id,
    '{}',
    jsonb_build_object(
      'name', r.name,
      'description', r.description,
      'servings', r.servings,
      'prepMinutes', r.prep_minutes,
      'cookMinutes', r.cook_minutes,
      'totalMinutes', r.total_minutes,
      'category', r.category,
      'tags', to_jsonb(r.tags),
      'imagePath', r.image_path,
      'notes', to_jsonb(r.notes),
      'vessel', r.vessel,
      'ingredients', coalesce((
        select jsonb_agg(
          jsonb_strip_nulls(jsonb_build_object(
            'qty', ri.qty, 'unit', ri.unit, 'item', ri.item, 'group', ri.group_name,
            'key', ri.key,
            'scale', case when ri.scale_min is not null then jsonb_build_object('min', ri.scale_min)
                          else to_jsonb(ri.scale) end
          ))
          || jsonb_build_object(
            'original', concat_ws(' ', ri.qty::text, ri.unit, ri.item),
            'ingredientName', i.name,
            'confirmed', true
          )
          order by ri.position)
        from public.recipe_ingredients ri
        join public.ingredients i on i.id = ri.ingredient_id
        where ri.recipe_id = r.id
      ), '[]'::jsonb),
      'steps', coalesce((
        select jsonb_agg(
          jsonb_strip_nulls(jsonb_build_object(
            'title', rs.title, 'text', rs.text, 'timerMinutes', rs.timer_minutes
          ))
          || jsonb_build_object('original', null, 'writtenByOwner', false)
          order by rs.position)
        from public.recipe_steps rs
        where rs.recipe_id = r.id
      ), '[]'::jsonb)
    )
  )
  returning id into v_draft_id;
  return v_draft_id;
exception
  -- Two opens at once (a double tap, two tabs): the other one made the draft; reopen it.
  when unique_violation then
    select id into v_draft_id from public.recipe_drafts
    where owner_id = (select auth.uid()) and edits_recipe_id = r.id and published_at is null;
    return v_draft_id;
end;
$$;

create or replace function public.publish_draft(p_draft_id uuid, p_slug text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.recipe_drafts;
  c jsonb;
  v_recipe_id uuid;
  v_slug text;
  h uuid;
  bad integer;
begin
  -- Published recipes are public pages under the site's name: admins only (ADR 0007).
  h := public.my_household_id();
  if h is null or not public.is_household_admin(h) then
    raise exception 'Only an admin can publish' using hint = 'not_admin';
  end if;

  select * into d from public.recipe_drafts where id = p_draft_id for update;
  if not found then
    raise exception 'No draft with that id' using hint = 'draft_not_found';
  end if;
  if d.published_recipe_id is not null or d.published_at is not null then
    raise exception 'This draft is already published' using hint = 'already_published';
  end if;
  if d.edits_recipe_id is not null then
    -- An edit keeps the recipe's link: slugs are permanent once published.
    select r.slug into v_slug from public.recipes r where r.id = d.edits_recipe_id;
    if p_slug is distinct from v_slug then
      raise exception 'An edit keeps the recipe''s link' using hint = 'bad_slug';
    end if;
  else
    if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug) > 80 then
      raise exception 'A link uses lowercase letters, numbers and single hyphens' using hint = 'bad_slug';
    end if;
    if exists (select 1 from public.recipes r where r.slug = p_slug) then
      raise exception 'That link is already taken' using hint = 'slug_taken';
    end if;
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

  -- Steps name lines by key ({butter}), so two lines can't share one.
  select count(*) into bad from (
    select i->>'key' from jsonb_array_elements(c->'ingredients') i
    where nullif(i->>'key', '') is not null
    group by i->>'key' having count(*) > 1
  ) dup;
  if bad > 0 then
    raise exception 'Two ingredient lines share a step name' using hint = 'duplicate_key';
  end if;

  -- A step name is lower-case letters, digits and dashes; a rule is whole, fixed, linear or a
  -- minimum above 0. Say so here, or the table's check reads as a bad number below.
  select count(*) into bad from jsonb_array_elements(c->'ingredients') i
  where (nullif(i->>'key', '') is not null and i->>'key' !~ '^[a-z][a-z0-9-]*$')
     or (jsonb_typeof(i->'scale') = 'string' and i->>'scale' not in ('whole', 'fixed', 'linear'))
     or (jsonb_typeof(i->'scale') = 'object'
         and (jsonb_typeof(i->'scale'->'min') <> 'number' or (i->'scale'->>'min')::numeric <= 0));
  if bad > 0 then
    raise exception 'An ingredient line has a step name or scale rule that isn''t valid'
      using hint = 'invalid_scaling';
  end if;

  -- New standard names join the household's list; existing ones are reused.
  insert into public.ingredients (household_id, name)
  select distinct h, lower(btrim(i->>'ingredientName'))
  from jsonb_array_elements(c->'ingredients') i
  on conflict (household_id, name) do nothing;

  if d.edits_recipe_id is not null then
    -- Rewrite the recipe in place: same id and slug, so links and AnyList imports still
    -- point at it. Its lines and steps are replaced whole, in their new order.
    update public.recipes set
      name = btrim(c->>'name'),
      description = btrim(c->>'description'),
      servings = (c->>'servings')::integer,
      prep_minutes = (c->>'prepMinutes')::integer,
      cook_minutes = (c->>'cookMinutes')::integer,
      total_minutes = (c->>'totalMinutes')::integer,
      category = nullif(btrim(coalesce(c->>'category', '')), ''),
      tags = coalesce(array(select jsonb_array_elements_text(c->'tags')), '{}'),
      image_path = nullif(c->>'imagePath', ''),
      notes = coalesce(array(select jsonb_array_elements_text(c->'notes')), '{}'),
      vessel = public.draft_vessel(c->'vessel')
    where id = d.edits_recipe_id and household_id = h
    returning id into v_recipe_id;
    if v_recipe_id is null then
      raise exception 'Only an admin of the recipe''s household can change it' using hint = 'not_admin';
    end if;
    delete from public.recipe_ingredients ri where ri.recipe_id = v_recipe_id;
    delete from public.recipe_steps rs where rs.recipe_id = v_recipe_id;
  else
    insert into public.recipes (
      household_id, slug, name, description, servings, prep_minutes, cook_minutes, total_minutes,
      category, tags, image_path, based_on, notes, vessel
    ) values (
      h,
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
      coalesce(array(select jsonb_array_elements_text(c->'notes')), '{}'),
      public.draft_vessel(c->'vessel')
    )
    returning id into v_recipe_id;
  end if;

  insert into public.recipe_ingredients (
    recipe_id, position, qty, unit, item, group_name, ingredient_id, key, scale, scale_min
  )
  select v_recipe_id, i.n, (i.v->>'qty')::numeric, nullif(btrim(coalesce(i.v->>'unit', '')), ''),
         btrim(i.v->>'item'), nullif(btrim(coalesce(i.v->>'group', '')), ''), ing.id,
         nullif(i.v->>'key', ''),
         case when jsonb_typeof(i.v->'scale') = 'string' and i.v->>'scale' <> 'linear'
              then i.v->>'scale' end,
         (i.v->'scale'->>'min')::numeric
  from jsonb_array_elements(c->'ingredients') with ordinality as i(v, n)
  join public.ingredients ing
    on ing.household_id = h and ing.name = lower(btrim(i.v->>'ingredientName'));

  insert into public.recipe_steps (recipe_id, position, title, text, timer_minutes)
  select v_recipe_id, s.n, nullif(btrim(coalesce(s.v->>'title', '')), ''), btrim(s.v->>'text'),
         (s.v->>'timerMinutes')::integer
  from jsonb_array_elements(c->'steps') with ordinality as s(v, n);

  update public.recipe_drafts
  set published_recipe_id = v_recipe_id, published_at = now()
  where id = d.id;

  return coalesce(v_slug, p_slug);
exception
  -- Two publishes racing for one slug: the second loses here instead of with a raw error.
  when unique_violation then
    raise exception 'That link is already taken' using hint = 'slug_taken';
  -- A value a table refuses (a quantity of 0, a timer of 0, a word where a number goes).
  -- Retrying won't help, so say what the database said instead of "try again".
  when check_violation or invalid_text_representation or numeric_value_out_of_range
    or not_null_violation then
    raise exception 'A number on the draft isn''t valid. Check quantities, timers and sizes for zeros.'
      using hint = 'invalid_value', detail = sqlerrm;
end;
$$;
