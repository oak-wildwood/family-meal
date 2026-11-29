-- Private recipe drafts (#61, #65). An import lands here; the owner rewrites the copied
-- text, confirms the ingredient matches and fills the gaps, then publishes it as a recipe.
--
-- Owner-only for reading and writing, like the pantry: the anon role gets no privileges
-- at all, and the policies match rows to the signed-in owner. A draft holds someone
-- else's text until it is rewritten, so it must never be readable by the public.

create table public.recipe_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Where the draft came from: a recipe website, a Claude recipe card, or pasted text.
  source_kind text not null check (source_kind in ('site', 'claude-card', 'pasted')),
  -- The link it was imported from, normalized by the import, so "already imported" is a
  -- lookup. Null for pasted text. Private: a card's share link never reaches a recipe.
  source_url text check (source_url ~ '^https?://'),
  -- What the published recipe credits (`recipes.based_on`): the source URL for a site,
  -- "Claude" for a card, null for pasted text. Shown on the draft as a fixed fact.
  based_on text check (based_on <> ''),
  -- The imported description and step text, exactly as read. Never changes after the
  -- import (see the trigger below): the review screen shows it as the original, and
  -- publishing compares the rewrite against it.
  original jsonb not null default '{}' check (jsonb_typeof(original) = 'object'),
  -- The working copy the owner edits (DraftContent in src/app/drafts/draft.model.ts).
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  -- Set when the draft is published. The recipe outlives a deleted draft, not the reverse.
  published_recipe_id uuid references public.recipes (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, source_url)
);

create index recipe_drafts_owner_created_idx on public.recipe_drafts (owner_id, created_at desc);
create index recipe_drafts_published_recipe_id_idx on public.recipe_drafts (published_recipe_id);

create trigger recipe_drafts_set_updated_at
  before update on public.recipe_drafts
  for each row execute function public.set_updated_at();

-- The original is the evidence of what was copied. If an edit could replace it, a
-- rewrite could be "made different" by changing the original instead of the text.
create function public.keep_draft_original()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.original is distinct from old.original then
    raise exception 'a draft''s original text cannot change'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger recipe_drafts_keep_original
  before update on public.recipe_drafts
  for each row execute function public.keep_draft_original();

revoke all on table public.recipe_drafts from anon, authenticated;
grant select, insert, update, delete on table public.recipe_drafts to authenticated;

alter table public.recipe_drafts enable row level security;

create policy "the owner reads drafts"
  on public.recipe_drafts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "the owner inserts drafts"
  on public.recipe_drafts for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "the owner updates drafts"
  on public.recipe_drafts for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "the owner deletes drafts"
  on public.recipe_drafts for delete to authenticated
  using (owner_id = (select auth.uid()));
