-- Meal planning, the pantry and the grocery list (the household app's Plan, Pantry and
-- Groceries tabs, designed in the "meal planning, pantry and groceries" canvas).
--
-- The plan is an ordered queue of dinners, not a calendar: no dates, only an order and,
-- once cooked, when. A new row's household defaults to the caller's, as elsewhere. Every table here belongs to a household, and every policy follows
-- ADR 0007's table: admins and members both read and edit the plan, the pantry and the
-- grocery list. Which controls a member sees is the app's choice, not the database's.
-- anon gets no privileges on any of these tables.

-- ---------------------------------------------------------------------------------
-- The old date-based plan. Nothing ever wrote to it (there was no planner), so it is
-- replaced. If a row exists, stop rather than lose it.
-- ---------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from public.meal_plan_entries) then
    raise exception 'meal_plan_entries has rows; move them to plan_meals before dropping it';
  end if;
end;
$$;

drop table public.meal_plan_entries;

-- ---------------------------------------------------------------------------------
-- Go-tos: quick fallback dinners with no recipe (pizza night, breakfast for dinner).
-- A name, an optional note, and optionally a few grocery items they need.
-- ---------------------------------------------------------------------------------

create table public.go_tos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household_id() references public.households (id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 80),
  note text check (note is null or length(note) <= 200),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (household_id, id)
);

create unique index go_tos_household_name_key on public.go_tos (household_id, lower(name));

create table public.go_to_ingredients (
  household_id uuid not null default public.my_household_id(),
  go_to_id uuid not null,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  primary key (go_to_id, ingredient_id),
  -- Composite, so an item can only hang off a go-to of the same household.
  foreign key (household_id, go_to_id) references public.go_tos (household_id, id) on delete cascade
);

create index go_to_ingredients_ingredient_id_idx on public.go_to_ingredients (ingredient_id);

-- ---------------------------------------------------------------------------------
-- Ideas: the recipes the household wants to cook soon. Go-tos are always on the shelf.
-- ---------------------------------------------------------------------------------

create table public.idea_recipes (
  household_id uuid not null default public.my_household_id() references public.households (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (household_id, recipe_id)
);

create index idea_recipes_recipe_id_idx on public.idea_recipes (recipe_id);

-- ---------------------------------------------------------------------------------
-- The plan: one row per planned dinner, a recipe or a go-to.
--
--   queued       archived_at null, cooked_at null      ("Up next", ordered by position)
--   cooked       archived_at null, cooked_at set       (crossed off, "Cooked" group)
--   history      cooked_at set                         ("last had", History)
--   in the fridge  cooked, has_leftovers, leftovers_eaten_at null
--
-- "Start a new plan" sets archived_at on the cooked ones; queued ones stay.
-- ---------------------------------------------------------------------------------

create table public.plan_meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household_id() references public.households (id) on delete cascade,
  recipe_id uuid references public.recipes (id) on delete cascade,
  go_to_id uuid,
  -- Order in the queue, smallest first. Gaps are fine; set_plan_order() renumbers.
  position integer not null default 0,
  lunch boolean not null default false,
  has_leftovers boolean not null default false,
  -- A loose guess ("about 4"), never a count anyone keeps exact.
  leftover_servings smallint check (leftover_servings is null or leftover_servings between 1 and 20),
  cooked_at timestamptz,
  leftovers_eaten_at timestamptz,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((recipe_id is null) <> (go_to_id is null)),
  check (archived_at is null or cooked_at is not null),
  foreign key (household_id, go_to_id) references public.go_tos (household_id, id) on delete cascade
);

create index plan_meals_household_open_idx on public.plan_meals (household_id, position)
  where archived_at is null;
create index plan_meals_household_cooked_idx on public.plan_meals (household_id, cooked_at desc)
  where cooked_at is not null;
create index plan_meals_recipe_id_idx on public.plan_meals (recipe_id);
create index plan_meals_go_to_id_idx on public.plan_meals (go_to_id);

-- Renumbers the open plan in the order given (the queue after a drag or a move). Runs as the
-- caller, so row-level security still decides which rows it may touch; ids from another
-- household are simply not updated.
create function public.set_plan_order(ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.plan_meals p
  set position = o.ord
  from unnest(ids) with ordinality as o (id, ord)
  where p.id = o.id and p.archived_at is null;
$$;

revoke all on function public.set_plan_order(uuid[]) from public, anon;
grant execute on function public.set_plan_order(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------------
-- The pantry: Have, Low or Out, and where it lives. No quantities, no expiry dates.
-- ---------------------------------------------------------------------------------

alter table public.pantry_items
  add column state text not null default 'have' check (state in ('have', 'low', 'out')),
  add column place text not null default 'pantry' check (place in ('pantry', 'fridge', 'freezer'));

update public.pantry_items
set state = case when not on_hand then 'out' when running_low then 'low' else 'have' end;

alter table public.pantry_items
  drop column on_hand,
  drop column running_low,
  drop column use_soon;

-- ---------------------------------------------------------------------------------
-- The grocery list. What the plan and the pantry need is worked out in the app; a row here
-- is something added by hand, or a tick on any line (ticking also marks the pantry Have).
-- ---------------------------------------------------------------------------------

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household_id() references public.households (id) on delete cascade,
  -- The standard name it matches, when there is one; then the line merges with the plan's
  -- and the pantry's lines for the same ingredient.
  ingredient_id uuid references public.ingredients (id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 120),
  added_by_hand boolean not null default true,
  ticked_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index grocery_items_household_ingredient_key
  on public.grocery_items (household_id, ingredient_id) where ingredient_id is not null;
create unique index grocery_items_household_name_key
  on public.grocery_items (household_id, lower(name)) where ingredient_id is null;
create index grocery_items_ingredient_id_idx on public.grocery_items (ingredient_id);

-- ---------------------------------------------------------------------------------
-- Privileges and policies
-- ---------------------------------------------------------------------------------

revoke all on table
  public.go_tos, public.go_to_ingredients, public.idea_recipes, public.plan_meals,
  public.grocery_items
  from anon, authenticated;
grant select, insert, update, delete on table
  public.go_tos, public.go_to_ingredients, public.idea_recipes, public.plan_meals,
  public.grocery_items
  to authenticated;

alter table public.go_tos enable row level security;
alter table public.go_to_ingredients enable row level security;
alter table public.idea_recipes enable row level security;
alter table public.plan_meals enable row level security;
alter table public.grocery_items enable row level security;

-- One set of four policies per table: a member of the row's household reads and writes it.
-- Where a row points at an ingredient, the ingredient must be the same household's (foreign
-- key checks bypass RLS, so the policy checks it).

create policy "members read go-tos"
  on public.go_tos for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add go-tos"
  on public.go_tos for insert to authenticated
  with check ((select public.is_household_member(household_id)));
create policy "members update go-tos"
  on public.go_tos for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
create policy "members remove go-tos"
  on public.go_tos for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy "members read go-to items"
  on public.go_to_ingredients for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add go-to items"
  on public.go_to_ingredients for insert to authenticated
  with check (
    (select public.is_household_member(household_id))
    and exists (
      select 1 from public.ingredients i
      where i.id = ingredient_id and i.household_id = go_to_ingredients.household_id
    )
  );
create policy "members remove go-to items"
  on public.go_to_ingredients for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy "members read ideas"
  on public.idea_recipes for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add ideas"
  on public.idea_recipes for insert to authenticated
  with check ((select public.is_household_member(household_id)));
create policy "members remove ideas"
  on public.idea_recipes for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy "members read the plan"
  on public.plan_meals for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add to the plan"
  on public.plan_meals for insert to authenticated
  with check ((select public.is_household_member(household_id)));
create policy "members update the plan"
  on public.plan_meals for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
create policy "members remove from the plan"
  on public.plan_meals for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy "members read the grocery list"
  on public.grocery_items for select to authenticated
  using ((select public.is_household_member(household_id)));
create policy "members add to the grocery list"
  on public.grocery_items for insert to authenticated
  with check (
    (select public.is_household_member(household_id))
    and (
      ingredient_id is null
      or exists (
        select 1 from public.ingredients i
        where i.id = ingredient_id and i.household_id = grocery_items.household_id
      )
    )
  );
create policy "members update the grocery list"
  on public.grocery_items for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check (
    (select public.is_household_member(household_id))
    and (
      ingredient_id is null
      or exists (
        select 1 from public.ingredients i
        where i.id = ingredient_id and i.household_id = grocery_items.household_id
      )
    )
  );
create policy "members remove from the grocery list"
  on public.grocery_items for delete to authenticated
  using ((select public.is_household_member(household_id)));
