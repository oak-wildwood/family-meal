import type { ScaleRule, Vessel } from '../recipes/recipe.model';

/**
 * A private recipe draft (#61): what an import creates and the review screen edits.
 * These are the shapes the import screens in admin/src/app/import/ bind to; the database
 * keeps them in `recipe_drafts.content` and `recipe_drafts.original` (jsonb).
 */

/** Where a draft came from. Only a Claude card may mark a step "I wrote this myself". */
/** 'recipe' is an edit of a published recipe (#28), opened with `edit_recipe`. */
/** 'go-to' is a go-to being made into a recipe, opened with `promote_go_to`. */
export type SourceKind = 'site' | 'claude-card' | 'pasted' | 'recipe' | 'go-to';

/** One ingredient line, split the way the recipe page and the JSON-LD need it. */
export interface DraftIngredient {
  qty?: number;
  unit?: string;
  /** Everything after the unit, prep notes included: "brown lentils, rinsed". */
  item: string;
  /** Optional heading the line sits under ("For the dressing"). */
  group?: string;
  /** Names the line for amounts in steps (`{butter}`); see Ingredient.key. */
  key?: string;
  /** How the line scales; linear when omitted. See Ingredient.scale. */
  scale?: ScaleRule;
  /** The line exactly as imported, for reference when the split looks wrong. */
  original: string;
  /** The standard ingredient name for the pantry ("brown lentils"), or null when none was found. */
  ingredientName: string | null;
  /**
   * False while the split or the match is the import's guess and it was unsure. "Looks
   * right" and "Change" both set it. A confident guess arrives already confirmed.
   */
  confirmed: boolean;
}

/** One step. A step is marked copied while its text matches an original; rewriting it is optional. */
export interface DraftStep {
  title?: string;
  text: string;
  /** The imported text of this step, shown collapsed under the rewrite. Null for a step the owner added. */
  original: string | null;
  timerMinutes?: number;
  /** "I wrote this myself": only counts on a Claude card (`source_kind` 'claude-card'). */
  writtenByOwner: boolean;
}

/** The working copy the owner edits. Null means a gap the owner has to fill. */
export interface DraftContent {
  name: string;
  description: string;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  category: string | null;
  tags: string[];
  ingredients: DraftIngredient[];
  steps: DraftStep[];
  /** Object path in the `recipe-photos` bucket. The photo is optional. */
  imagePath: string | null;
  notes: string[];
  /** The pan or pot it's made in, when scaling should say something about it. */
  vessel?: Vessel | null;
}

/** The imported text, kept unchanged so a rewrite can be told from a copy. */
export interface DraftOriginal {
  description?: string | null;
  steps?: string[];
}

/** A draft as the app holds it. */
export interface Draft {
  id: string;
  sourceKind: SourceKind;
  /** The link it came from. Private: it is not what the recipe credits. */
  sourceUrl: string | null;
  /** What the published recipe credits ("Based on example.com"): a URL, "Claude", or nothing. */
  basedOn: string | null;
  original: DraftOriginal;
  content: DraftContent;
  /** Set once the draft is published. */
  publishedSlug: string | null;
  /** For an edit: the published recipe's link, which publishing keeps. */
  editsSlug?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One row of the drafts list (`/admin`). */
export interface DraftSummary {
  id: string;
  name: string;
  sourceKind: SourceKind;
  sourceUrl: string | null;
  createdAt: string;
  progress: DraftProgress;
}

/** Which field an item on the summary jumps to. */
export type DraftTarget =
  | { kind: 'description' }
  | { kind: 'step'; index: number }
  | { kind: 'ingredient'; index: number }
  | { kind: 'detail'; field: DetailField };

export type DetailField =
  'servings' | 'prepMinutes' | 'cookMinutes' | 'totalMinutes' | 'category' | 'tags';

/**
 * What is left on a draft, by the field kinds of the design: text still in the source's
 * words, empty text, guesses to confirm, and gaps to fill. Empty text, unconfirmed ingredient
 * lines and `required` gaps block Publish; copied text and optional gaps (category, tags) are reminders.
 */
export interface DraftProgress {
  /** The description and the steps still in the source's words. Rewriting is optional. */
  copied: DraftTarget[];
  /** An empty description or step. These block Publish. */
  empty: DraftTarget[];
  /**
   * Steps that ask for more of an ingredient than the list has ("2 pounds" of a 1 pound
   * line), the drift that comes from cutting the list down and not the steps. A reminder.
   */
  mismatched: { index: number; says: string; listed: string }[];
  /** Ingredient lines whose split or standard name is an unconfirmed guess. These block Publish. */
  toConfirm: DraftTarget[];
  /** Missing details. `required` ones (servings and the three times) block Publish. */
  gaps: { field: DetailField; required: boolean }[];
  /** Everything above except `copied`, counted: "2 to fix" on the drafts list, "6 left" on the summary. */
  left: number;
  /** True when Publish can be tapped. */
  canPublish: boolean;
  /** Why Publish is disabled, for the bar under the button. Null when it is enabled. */
  blockedReason: string | null;
}
