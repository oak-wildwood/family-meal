-- Promoting a go-to to a full recipe. A go-to can stand for a recipe idea that isn't written
-- yet; "Make it a recipe" opens a draft from it (promote_go_to), the admin fills it in on the
-- same review screens an import uses, and publishing the draft replaces the go-to with the
-- new recipe everywhere the planner used it: the plan, History and the Ideas shelf.
--
-- New refusal hints: go_to_not_found and not_admin (promote_go_to).

alter table public.recipe_drafts drop constraint recipe_drafts_source_kind_check;
alter table public.recipe_drafts add constraint recipe_drafts_source_kind_check
  check (source_kind in ('site', 'claude-card', 'pasted', 'recipe', 'go-to'));

-- The go-to a draft was started from. Deleting the go-to leaves the draft as it is.
alter table public.recipe_drafts
  add column go_to_id uuid references public.go_tos (id) on delete set null;

-- Only a draft made from a go-to names one, so publishing any other draft never replaces a
-- go-to. One way only: the go-to may be deleted (or replaced on publish) under its draft.
alter table public.recipe_drafts add constraint recipe_drafts_go_to_check
  check (go_to_id is null or source_kind = 'go-to');

create index recipe_drafts_go_to_id_idx on public.recipe_drafts (go_to_id);

-- One open draft per go-to and person: "Make it a recipe" again reopens it.
create unique index recipe_drafts_open_go_to_idx
  on public.recipe_drafts (owner_id, go_to_id)
  where go_to_id is not null and published_at is null;

-- The go-to as a new draft, in the shape DraftContent has (src/shared/drafts/draft.model.ts):
-- its name, its note as a first description, and the grocery items it needs as ingredient
-- lines. Those lines have no amounts yet, so they arrive unconfirmed for the admin to check.
-- Returns the draft's id.
create function public.promote_go_to(p_go_to_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g public.go_tos;
  v_draft_id uuid;
begin
  -- Row-level security hides other households' go-tos, so they read as not found.
  select * into g from public.go_tos where id = p_go_to_id;
  if not found then
    raise exception 'No go-to with that id' using hint = 'go_to_not_found';
  end if;
  if not public.is_household_admin(g.household_id) then
    raise exception 'Only an admin can make a recipe' using hint = 'not_admin';
  end if;

  select id into v_draft_id from public.recipe_drafts
  where owner_id = (select auth.uid()) and go_to_id = g.id and published_at is null;
  if found then
    return v_draft_id;
  end if;

  insert into public.recipe_drafts (source_kind, go_to_id, original, content)
  values (
    'go-to',
    g.id,
    '{}',
    jsonb_build_object(
      'name', g.name,
      'description', coalesce(g.note, ''),
      'servings', null,
      'prepMinutes', null,
      'cookMinutes', null,
      'totalMinutes', null,
      'category', null,
      'tags', '[]'::jsonb,
      'imagePath', null,
      'notes', '[]'::jsonb,
      'ingredients', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'item', i.name,
            'original', i.name,
            'ingredientName', i.name,
            'confirmed', false
          )
          order by i.name)
        from public.go_to_ingredients gi
        join public.ingredients i on i.id = gi.ingredient_id
        where gi.go_to_id = g.id
      ), '[]'::jsonb),
      'steps', '[]'::jsonb
    )
  )
  returning id into v_draft_id;
  return v_draft_id;
exception
  -- Two opens at once (a double tap, two tabs): the other one made the draft; reopen it.
  when unique_violation then
    select id into v_draft_id from public.recipe_drafts
    where owner_id = (select auth.uid()) and go_to_id = g.id and published_at is null;
    return v_draft_id;
end;
$$;

revoke all on function public.promote_go_to(uuid) from public, anon;
grant execute on function public.promote_go_to(uuid) to authenticated;

-- When a draft made from a go-to is published, the recipe takes the go-to's place: planned
-- and cooked meals point at the recipe (so "last had" carries over), the recipe goes on the
-- Ideas shelf (go-tos were always there), and the go-to is removed. The meals move first,
-- since deleting the go-to cascades to the meals that still point at it.
--
-- Runs as the publisher, so row-level security limits every statement to their household:
-- a draft forged to name another household's go-to changes nothing there.
create function public.replace_promoted_go_to()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  h uuid;
begin
  select household_id into h from public.recipes where id = new.published_recipe_id;

  update public.plan_meals
  set recipe_id = new.published_recipe_id, go_to_id = null
  where go_to_id = new.go_to_id and household_id = h;

  insert into public.idea_recipes (household_id, recipe_id)
  values (h, new.published_recipe_id)
  on conflict do nothing;

  delete from public.go_tos where id = new.go_to_id and household_id = h;
  return new;
end;
$$;

create trigger recipe_drafts_replace_promoted_go_to
  after update of published_recipe_id on public.recipe_drafts
  for each row
  when (old.published_recipe_id is null and new.published_recipe_id is not null
        and new.go_to_id is not null)
  execute function public.replace_promoted_go_to();
