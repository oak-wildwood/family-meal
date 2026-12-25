-- A recipe imported from Google's share sheet credited the share.google short link. The
-- import now saves the page it points to; this fixes the one saved before that. SQL can't
-- follow a redirect, so the link's target is written out.

update public.recipes
set based_on = 'https://www.thevanillabeanblog.com/sesame-chocolate-chip-pan-banging-cookies'
where based_on = 'https://share.google/loHSo7pHWwltJHFfZ';

-- Its drafts too: the import looks for source_url to say "already imported", and an open
-- edit shows based_on.
update public.recipe_drafts
set based_on = 'https://www.thevanillabeanblog.com/sesame-chocolate-chip-pan-banging-cookies'
where based_on = 'https://share.google/loHSo7pHWwltJHFfZ';

-- One draft per owner and link, so leave the share link where the page has its own draft.
update public.recipe_drafts d
set source_url = 'https://www.thevanillabeanblog.com/sesame-chocolate-chip-pan-banging-cookies'
where d.source_url = 'https://share.google/loHSo7pHWwltJHFfZ'
  and not exists (
    select 1 from public.recipe_drafts o
    where o.owner_id = d.owner_id
      and o.source_url = 'https://www.thevanillabeanblog.com/sesame-chocolate-chip-pan-banging-cookies'
  );
