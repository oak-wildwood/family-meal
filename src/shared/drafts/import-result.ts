/** What `POST /api/import` answers (src/server/import). Each maps to one import state in the design. */
export type ImportResult =
  | { result: 'created'; draftId: string }
  /** The page has no recipe data. Next step: paste the recipe text. */
  | { result: 'no_recipe' }
  /** The pasted text has no ingredients or steps we could find. */
  | { result: 'unreadable_text' }
  /** The site refused or didn't load. Next step: retry, or paste. */
  | { result: 'blocked'; message: string }
  /** A Family Meal recipe. Next step: open it. */
  | { result: 'own_recipe'; path: string }
  /** Imported before. Next step: open the draft, or the published recipe. */
  | { result: 'already_imported'; draftId: string | null; slug: string | null };
