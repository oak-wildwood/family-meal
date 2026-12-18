-- Remembered sizes for recipe scaling (thread "Scale recipes intelligently", 2026-12-18).
--
-- - recipe_scales: the size a signed-in person last chose for a recipe (2/3x, or a 3 qt pot),
--   so the recipe opens at that size for them next time. Each person's own: nobody else reads
--   or writes their rows, and the public always sees the recipe as written.
-- - plan_meals.scale_factor / scale_quarts: the size a planned dinner is made at, so its
--   grocery amounts follow it.
--
-- A size is either a factor (2/3, 2) or a pot size in quarts, as the TypeScript ScaleChoice.
-- No row, or both columns null, means the recipe as written.

create table public.recipe_scales (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  factor numeric check (factor > 0 and factor <= 12),
  quarts numeric check (quarts > 0 and quarts <= 30),
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id),
  check ((factor is null) <> (quarts is null))
);

create index recipe_scales_recipe_id_idx on public.recipe_scales (recipe_id);

alter table public.recipe_scales enable row level security;

revoke all on public.recipe_scales from anon;
grant select, insert, update, delete on public.recipe_scales to authenticated;

create policy "people read their own sizes"
  on public.recipe_scales for select to authenticated
  using (user_id = (select auth.uid()));
create policy "people save their own sizes"
  on public.recipe_scales for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "people change their own sizes"
  on public.recipe_scales for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "people clear their own sizes"
  on public.recipe_scales for delete to authenticated
  using (user_id = (select auth.uid()));

alter table public.plan_meals
  add column scale_factor numeric check (scale_factor > 0 and scale_factor <= 12),
  add column scale_quarts numeric check (scale_quarts > 0 and scale_quarts <= 30),
  add constraint plan_meals_one_scale check (scale_factor is null or scale_quarts is null);
