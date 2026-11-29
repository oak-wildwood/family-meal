import {
  DetailField,
  Draft,
  DraftContent,
  DraftOriginal,
  DraftProgress,
  DraftTarget,
  SourceKind,
} from './draft.model';

/**
 * How text is compared with the original: case, spacing and a trailing full stop
 * don't make a rewrite. `publish_draft` (supabase/migrations) compares the same way in the database,
 * so the button and the database agree on what is still copied.
 */
export function normalizeText(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');
}

const REQUIRED: readonly DetailField[] = ['servings', 'prepMinutes', 'cookMinutes', 'totalMinutes'];

/** True while the text is empty or still reads as one of the originals. */
function isCopied(text: string, originals: readonly string[]): boolean {
  const mine = normalizeText(text);
  return mine === '' || originals.some((o) => normalizeText(o) === mine);
}

/**
 * Everything the summary, the drafts list and the Publish button say about a draft.
 * Publish waits for the rewrites, a standard name on every ingredient line, servings
 * and the three times (#61; AnyList shows the times, and recipe:check requires them).
 * Category, tags and unconfirmed-but-named guesses are counted, but don't block.
 */
export function draftProgress(
  content: DraftContent,
  original: DraftOriginal,
  sourceKind: SourceKind,
): DraftProgress {
  const originalSteps = original.steps ?? [];
  const originalDescription = original.description ? [original.description] : [];
  const mayVouch = sourceKind === 'claude-card';

  const mustChange: DraftTarget[] = [];
  if (isCopied(content.description, originalDescription)) mustChange.push({ kind: 'description' });
  content.steps.forEach((step, index) => {
    const vouched = mayVouch && step.writtenByOwner && normalizeText(step.text) !== '';
    if (!vouched && isCopied(step.text, originalSteps)) mustChange.push({ kind: 'step', index });
  });

  const unnamed: DraftTarget[] = [];
  const toConfirm: DraftTarget[] = [];
  content.ingredients.forEach((line, index) => {
    if (!line.ingredientName?.trim()) unnamed.push({ kind: 'ingredient', index });
    if (!line.ingredientName?.trim() || !line.confirmed)
      toConfirm.push({ kind: 'ingredient', index });
  });

  const gaps: DraftProgress['gaps'] = [];
  for (const field of REQUIRED) {
    const value = content[field as 'servings'];
    // Whole numbers only, as publish_draft checks them: 2.5 servings can't be published.
    const min = field === 'servings' ? 1 : 0;
    const missing = value == null || !Number.isInteger(value) || value < min;
    if (missing) gaps.push({ field, required: true });
  }
  if (!content.category?.trim()) gaps.push({ field: 'category', required: false });
  if (content.tags.length === 0) gaps.push({ field: 'tags', required: false });

  const requiredGaps = gaps.filter((g) => g.required).length;
  const reasons = [
    !content.name.trim() && 'Add a name',
    content.ingredients.length === 0 && 'Add an ingredient',
    content.steps.length === 0 && 'Add a step',
    mustChange.length > 0 && rewriteReason(mustChange),
    unnamed.length > 0 &&
      countOf(unnamed.length, 'ingredient needs', 'ingredients need') + ' a name',
    requiredGaps > 0 && missingReason(gaps),
  ].filter((r): r is string => !!r);

  return {
    mustChange,
    toConfirm,
    gaps,
    left: mustChange.length + toConfirm.length + gaps.length,
    canPublish: reasons.length === 0,
    blockedReason: reasons.length ? reasons.join(' · ') : null,
  };
}

/** draftProgress for a whole draft. */
export function progressOf(
  draft: Pick<Draft, 'content' | 'original' | 'sourceKind'>,
): DraftProgress {
  return draftProgress(draft.content, draft.original, draft.sourceKind);
}

function rewriteReason(mustChange: DraftTarget[]): string {
  const steps = mustChange.filter((t) => t.kind === 'step').length;
  const description = mustChange.some((t) => t.kind === 'description');
  const parts = [
    description && 'the description',
    steps > 0 && countOf(steps, 'step', 'steps'),
  ].filter(Boolean);
  return `Rewrite ${parts.join(' and ')} in your own words`;
}

function missingReason(gaps: DraftProgress['gaps']): string {
  const labels: Record<string, string> = {
    servings: 'servings',
    prepMinutes: 'prep time',
    cookMinutes: 'cook time',
    totalMinutes: 'total time',
  };
  const missing = gaps.filter((g) => g.required).map((g) => labels[g.field]);
  return `Add ${listOf(missing)}`;
}

function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function listOf(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
