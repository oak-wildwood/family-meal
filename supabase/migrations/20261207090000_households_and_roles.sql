-- Households and roles (ADR 0007, #99).
--
-- Every owner-only policy moves onto household roles in this one migration, so no table is
-- ever left with the new column but the old policies, or with no policies at all.
--
--   admin   edits and publishes recipes, uploads photos, manages members
--   member  reads and edits the pantry and the meal plan
--   (none)  a public viewer: signed out, or signed in with no membership
--
-- Roles are read from household_members on every request (not copied into the JWT), so
-- removing a member takes effect on their next request. Drafts stay per person.

-- ---------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_id_idx on public.household_members (user_id);

-- An admin names who may join; claim_invite() (#101) turns a matching sign-in into a member.
create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email text not null check (email <> '' and email = lower(btrim(email))),
  role text not null check (role in ('admin', 'member')),
  invited_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique (household_id, email)
);

-- ---------------------------------------------------------------------------------
-- Helpers. security definer so a policy can read household_members without that table's
-- own policies getting in the way (a policy that queried its own table would recurse).
-- my_household_id() takes no argument, so (select …) runs it once per statement; the other
-- two take the row's household and run per row, as one primary-key lookup each.
-- ---------------------------------------------------------------------------------

create function public.is_household_member(h uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = h and m.user_id = (select auth.uid())
  );
$$;

create function public.is_household_admin(h uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = h and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;

-- The caller's household, or null. One per person for now (ADR 0007 says what changes
-- when a person can be in several).
create function public.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.household_id from public.household_members m
  where m.user_id = (select auth.uid())
  order by m.created_at, m.household_id
  limit 1;
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.is_household_admin(uuid) from public, anon;
revoke all on function public.my_household_id() from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_admin(uuid) to authenticated;
grant execute on function public.my_household_id() to authenticated;

-- A household always keeps an admin, so nobody can lock it out by leaving or demoting the
-- last one. Skipped when the household itself is being deleted (a cascade). It locks the
-- household row first, so two admins demoting each other at once can't both pass the check.
-- security definer: the lock and the count must see the household whatever the caller's
-- policies allow.
create function public.keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'admin' or (tg_op = 'UPDATE' and new.role = 'admin' and new.household_id = old.household_id) then
    return coalesce(new, old);
  end if;
  perform 1 from public.households h where h.id = old.household_id for update;
  if not found then
    return coalesce(new, old);
  end if;
  if not exists (
    select 1 from public.household_members m
    where m.household_id = old.household_id and m.role = 'admin' and m.user_id <> old.user_id
  ) then
    raise exception 'A household needs at least one admin' using hint = 'last_admin';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger household_members_keep_an_admin
  before update or delete on public.household_members
  for each row execute function public.keep_an_admin();

-- Nobody changes their own role, so an admin can't demote themselves by accident and a
-- member can't promote themselves. Another admin makes the change. (auth.uid() is null for
-- the service role and the dashboard, which may.)
create function public.no_own_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.user_id = auth.uid() and new.role is distinct from old.role then
    raise exception 'Another admin has to change your role' using hint = 'own_role';
  end if;
  return new;
end;
$$;

create trigger household_members_no_own_role_change
  before update on public.household_members
  for each row execute function public.no_own_role_change();

-- ---------------------------------------------------------------------------------
-- The one household. Signup is off, so every existing account is the owner's; it becomes
-- the admin. (On the local stack the seed adds its stand-in owner after this runs.)
-- ---------------------------------------------------------------------------------

insert into public.households (name) values ('Household');

insert into public.household_members (household_id, user_id, role)
select h.id, u.id, 'admin'
from public.households h cross join auth.users u;

-- ---------------------------------------------------------------------------------
-- Drop the owner policies before the columns they read change.
-- ---------------------------------------------------------------------------------

drop policy "the owner inserts ingredients" on public.ingredients;
drop policy "the owner updates ingredients" on public.ingredients;
drop policy "the owner deletes ingredients" on public.ingredients;
drop policy "the owner inserts recipes" on public.recipes;
drop policy "the owner updates recipes" on public.recipes;
drop policy "the owner deletes recipes" on public.recipes;
drop policy "the recipe owner inserts recipe ingredients" on public.recipe_ingredients;
drop policy "the recipe owner updates recipe ingredients" on public.recipe_ingredients;
drop policy "the recipe owner deletes recipe ingredients" on public.recipe_ingredients;
drop policy "the recipe owner inserts recipe steps" on public.recipe_steps;
drop policy "the recipe owner updates recipe steps" on public.recipe_steps;
drop policy "the recipe owner deletes recipe steps" on public.recipe_steps;
drop policy "the owner reads the pantry" on public.pantry_items;
drop policy "the owner inserts pantry items" on public.pantry_items;
drop policy "the owner updates pantry items" on public.pantry_items;
drop policy "the owner deletes pantry items" on public.pantry_items;
drop policy "the owner reads the meal plan" on public.meal_plan_entries;
drop policy "the owner inserts meal plan entries" on public.meal_plan_entries;
drop policy "the owner updates meal plan entries" on public.meal_plan_entries;
drop policy "the owner deletes meal plan entries" on public.meal_plan_entries;
drop policy "the owner inserts drafts" on public.recipe_drafts;
drop policy "signed-in users upload recipe photos" on storage.objects;
drop policy "uploaders see their recipe photos" on storage.objects;
drop policy "uploaders replace their recipe photos" on storage.objects;
drop policy "uploaders delete their recipe photos" on storage.objects;

-- ---------------------------------------------------------------------------------
-- household_id on household-owned rows; owner_id becomes created_by (who made it, kept for
-- the record, and no longer deleted with that account).
-- ---------------------------------------------------------------------------------

alter table public.recipes add column household_id uuid references public.households (id) on delete cascade;
alter table public.ingredients add column household_id uuid references public.households (id) on delete cascade;
alter table public.pantry_items add column household_id uuid references public.households (id) on delete cascade;
alter table public.meal_plan_entries add column household_id uuid references public.households (id) on delete cascade;

update public.recipes set household_id = (select id from public.households);
update public.ingredients set household_id = (select id from public.households);
update public.pantry_items set household_id = (select id from public.households);
update public.meal_plan_entries set household_id = (select id from public.households);

alter table public.recipes
  alter column household_id set not null,
  alter column household_id set default public.my_household_id();
alter table public.ingredients
  alter column household_id set not null,
  alter column household_id set default public.my_household_id();
alter table public.pantry_items
  alter column household_id set not null,
  alter column household_id set default public.my_household_id();
alter table public.meal_plan_entries
  alter column household_id set not null,
  alter column household_id set default public.my_household_id();

create index recipes_household_id_idx on public.recipes (household_id);

-- Ingredient names are unique per household, not per person.
alter table public.ingredients drop constraint ingredients_owner_id_name_key;
alter table public.ingredients add constraint ingredients_household_id_name_key unique (household_id, name);

-- The pantry is the household's: one row per ingredient.
alter table public.pantry_items drop constraint pantry_items_owner_id_ingredient_id_key;
alter table public.pantry_items drop column owner_id;
alter table public.pantry_items add constraint pantry_items_household_id_ingredient_id_key
  unique (household_id, ingredient_id);

-- A leftover still points at a cook entry of the same household (composite key, as before).
alter table public.meal_plan_entries drop constraint meal_plan_entries_owner_id_source_entry_id_fkey;
alter table public.meal_plan_entries drop constraint meal_plan_entries_owner_id_id_key;
drop index public.meal_plan_entries_owner_date_idx;
alter table public.meal_plan_entries add constraint meal_plan_entries_household_id_id_key unique (household_id, id);
alter table public.meal_plan_entries add constraint meal_plan_entries_household_id_source_entry_id_fkey
  foreign key (household_id, source_entry_id)
  references public.meal_plan_entries (household_id, id) on delete cascade;
create index meal_plan_entries_household_date_idx on public.meal_plan_entries (household_id, plan_date);

alter table public.recipes rename column owner_id to created_by;
alter table public.ingredients rename column owner_id to created_by;
alter table public.meal_plan_entries rename column owner_id to created_by;
alter table public.recipes drop constraint recipes_owner_id_fkey;
alter table public.ingredients drop constraint ingredients_owner_id_fkey;
alter table public.meal_plan_entries drop constraint meal_plan_entries_owner_id_fkey;
alter table public.recipes alter column created_by drop not null;
alter table public.ingredients alter column created_by drop not null;
alter table public.meal_plan_entries alter column created_by drop not null;
alter table public.recipes add constraint recipes_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete set null;
alter table public.ingredients add constraint ingredients_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete set null;
alter table public.meal_plan_entries add constraint meal_plan_entries_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete set null;

-- ---------------------------------------------------------------------------------
-- Privileges. anon gets nothing on the new tables, as with the pantry.
-- ---------------------------------------------------------------------------------

revoke all on table public.households, public.household_members, public.household_invites
  from anon, authenticated;
grant select, update on table public.households to authenticated;
grant select, insert, update, delete on table public.household_members, public.household_invites
  to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

-- ---------------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------------

create policy "members read their household"
  on public.households for select to authenticated
  using ((select public.is_household_member(id)));
create policy "admins rename their household"
  on public.households for update to authenticated
  using ((select public.is_household_admin(id)))
  with check ((select public.is_household_admin(id)));

create policy "members see who is in their household"
  on public.household_members for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "admins add members"
  on public.household_members for insert to authenticated
  with check ((select public.is_household_admin(household_id)));
create policy "admins change members"
  on public.household_members for update to authenticated
  using ((select public.is_household_admin(household_id)))
  with check ((select public.is_household_admin(household_id)));
create policy "admins remove members, and anyone can leave"
  on public.household_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_household_admin(household_id))
  );

create policy "admins read invites"
  on public.household_invites for select to authenticated
  using ((select public.is_household_admin(household_id)));
create policy "admins add invites"
  on public.household_invites for insert to authenticated
  with check ((select public.is_household_admin(household_id)));
create policy "admins change invites"
  on public.household_invites for update to authenticated
  using ((select public.is_household_admin(household_id)))
  with check ((select public.is_household_admin(household_id)));
create policy "admins remove invites"
  on public.household_invites for delete to authenticated
  using ((select public.is_household_admin(household_id)));

-- Recipes stay public to read (their select policies are unchanged); admins write them.
create policy "admins insert recipes"
  on public.recipes for insert to authenticated
  with check ((select public.is_household_admin(household_id)));
create policy "admins update recipes"
  on public.recipes for update to authenticated
  using ((select public.is_household_admin(household_id)))
  with check ((select public.is_household_admin(household_id)));
create policy "admins delete recipes"
  on public.recipes for delete to authenticated
  using ((select public.is_household_admin(household_id)));

-- Lines and steps belong to their recipe's household. Foreign key checks bypass RLS, so a
-- line also checks that its standard name is from the same household.
create policy "admins insert recipe ingredients"
  on public.recipe_ingredients for insert to authenticated
  with check (exists (
    select 1 from public.recipes r join public.ingredients i on i.household_id = r.household_id
    where r.id = recipe_id and i.id = ingredient_id
      and (select public.is_household_admin(r.household_id))
  ));
create policy "admins update recipe ingredients"
  on public.recipe_ingredients for update to authenticated
  using (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ))
  with check (exists (
    select 1 from public.recipes r join public.ingredients i on i.household_id = r.household_id
    where r.id = recipe_id and i.id = ingredient_id
      and (select public.is_household_admin(r.household_id))
  ));
create policy "admins delete recipe ingredients"
  on public.recipe_ingredients for delete to authenticated
  using (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ));

create policy "admins insert recipe steps"
  on public.recipe_steps for insert to authenticated
  with check (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ));
create policy "admins update recipe steps"
  on public.recipe_steps for update to authenticated
  using (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ))
  with check (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ));
create policy "admins delete recipe steps"
  on public.recipe_steps for delete to authenticated
  using (exists (
    select 1 from public.recipes r
    where r.id = recipe_id and (select public.is_household_admin(r.household_id))
  ));

-- Standard names: members add them (a new pantry item may need one); admins rename or
-- remove them, since published recipes point at them.
create policy "members add ingredient names"
  on public.ingredients for insert to authenticated
  with check ((select public.is_household_member(household_id)));
create policy "admins update ingredient names"
  on public.ingredients for update to authenticated
  using ((select public.is_household_admin(household_id)))
  with check ((select public.is_household_admin(household_id)));
create policy "admins delete ingredient names"
  on public.ingredients for delete to authenticated
  using ((select public.is_household_admin(household_id)));

create policy "members read the pantry"
  on public.pantry_items for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add pantry items"
  on public.pantry_items for insert to authenticated
  with check (
    (select public.is_household_member(household_id))
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id and i.household_id = pantry_items.household_id
    )
  );
create policy "members update pantry items"
  on public.pantry_items for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check (
    (select public.is_household_member(household_id))
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id and i.household_id = pantry_items.household_id
    )
  );
create policy "members remove pantry items"
  on public.pantry_items for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy "members read the meal plan"
  on public.meal_plan_entries for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add meal plan entries"
  on public.meal_plan_entries for insert to authenticated
  with check ((select public.is_household_member(household_id)));
create policy "members update meal plan entries"
  on public.meal_plan_entries for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
create policy "members remove meal plan entries"
  on public.meal_plan_entries for delete to authenticated
  using ((select public.is_household_member(household_id)));

-- Drafts stay the owner's own (read, update, delete unchanged); only an admin starts one.
create policy "admins start drafts"
  on public.recipe_drafts for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (select public.is_household_admin(public.my_household_id()))
  );

-- Recipe photos are served on public pages, so only admins upload, replace or remove them.
-- The bucket has no household folders, so a photo belongs to the household of whoever
-- uploaded it (storage sets owner_id): an admin manages their own household's photos only.
create function public.photo_in_my_household(uploader text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.user_id::text = uploader and m.household_id = public.my_household_id()
  );
$$;
revoke all on function public.photo_in_my_household(text) from public, anon;
grant execute on function public.photo_in_my_household(text) to authenticated;

create policy "admins see recipe photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select public.is_household_admin(public.my_household_id()))
    and public.photo_in_my_household(owner_id)
  );
create policy "admins upload recipe photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-photos' and (select public.is_household_admin(public.my_household_id())));
create policy "admins replace recipe photos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select public.is_household_admin(public.my_household_id()))
    and public.photo_in_my_household(owner_id)
  )
  with check (bucket_id = 'recipe-photos' and (select public.is_household_admin(public.my_household_id())));
create policy "admins delete recipe photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select public.is_household_admin(public.my_household_id()))
    and public.photo_in_my_household(owner_id)
  );

-- ---------------------------------------------------------------------------------
-- Editing and publishing: admins only, and both write the household. Otherwise as in
-- 20261207080000_edit_published_recipes.sql. New refusal hint: not_admin (replaces
-- not_owner).
-- ---------------------------------------------------------------------------------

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
      'ingredients', coalesce((
        select jsonb_agg(
          jsonb_strip_nulls(jsonb_build_object(
            'qty', ri.qty, 'unit', ri.unit, 'item', ri.item, 'group', ri.group_name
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
      notes = coalesce(array(select jsonb_array_elements_text(c->'notes')), '{}')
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
      category, tags, image_path, based_on, notes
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
      coalesce(array(select jsonb_array_elements_text(c->'notes')), '{}')
    )
    returning id into v_recipe_id;
  end if;

  insert into public.recipe_ingredients (recipe_id, position, qty, unit, item, group_name, ingredient_id)
  select v_recipe_id, i.n, (i.v->>'qty')::numeric, nullif(btrim(coalesce(i.v->>'unit', '')), ''),
         btrim(i.v->>'item'), nullif(btrim(coalesce(i.v->>'group', '')), ''), ing.id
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
    raise exception 'A number on the draft isn''t valid. Check quantities and timers for zeros.'
      using hint = 'invalid_value', detail = sqlerrm;
end;
$$;
