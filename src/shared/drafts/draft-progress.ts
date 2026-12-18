import {
  DetailField,
  Draft,
  DraftContent,
  DraftOriginal,
  DraftProgress,
  DraftTarget,
  SourceKind,
} from './draft.model';
import { findMismatches } from '../recipes/scaling/linker';

/**
 * How text is compared with the original: case, spacing and a trailing full stop
 * don't make a rewrite. Copied text no longer blocks Publish (Oak, 2026-11-30); the screen
 * only marks it, so a rewrite stays an option.
 */
export function normalizeText(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');
}

const REQUIRED: readonly DetailField[] = ['servings', 'prepMinutes', 'cookMinutes', 'totalMinutes'];

/** True while the (non-empty) text still reads as one of the originals. */
function isCopied(text: string, originals: readonly string[]): boolean {
  const mine = normalizeText(text);
  return mine !== '' && originals.some((o) => normalizeText(o) === mine);
}

/**
 * Everything the summary, the drafts list and the Publish button say about a draft.
 * Publish waits for every ingredient line to be confirmed, words in the description and
 * every step, servings and the three times (#61; AnyList shows the times, and recipe:check
 * requires them). `publish_draft` (supabase/migrations) checks the same things.
 * Text still in the source's words, category and tags are counted, but don't block.
 */
export function draftProgress(
  content: DraftContent,
  original: DraftOriginal,
  sourceKind: SourceKind,
): DraftProgress {
  const originalSteps = original.steps ?? [];
  const originalDescription = original.description ? [original.description] : [];
  const mayVouch = sourceKind === 'claude-card';

  const copied: DraftTarget[] = [];
  const empty: DraftTarget[] = [];
  if (normalizeText(content.description) === '') empty.push({ kind: 'description' });
  else if (isCopied(content.description, originalDescription)) copied.push({ kind: 'description' });
  content.steps.forEach((step, index) => {
    if (normalizeText(step.text) === '') return void empty.push({ kind: 'step', index });
    const vouched = mayVouch && step.writtenByOwner;
    // A lead-in moved into the title ("Make the sauce: Whisk…") is still the source's words.
    const asImported = step.title ? `${step.title}: ${step.text}` : step.text;
    const stillCopied = isCopied(step.text, originalSteps) || isCopied(asImported, originalSteps);
    if (!vouched && stillCopied) copied.push({ kind: 'step', index });
  });
  const emptySteps = empty.filter((t) => t.kind === 'step').length;

  const lines = content.ingredients.map((l) => ({
    ...(l.qty != null && { qty: l.qty }),
    ...(l.unit && { unit: l.unit }),
    item: l.item,
  }));
  const mismatched = findMismatches(lines, content.steps).map((m) => ({
    index: m.step,
    says: m.phrase,
    listed: m.listed ?? '',
  }));

  const toConfirm: DraftTarget[] = [];
  content.ingredients.forEach((line, index) => {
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
    empty.some((t) => t.kind === 'description') && 'Add a description',
    emptySteps > 0 && `Add words to ${countOf(emptySteps, 'empty step', 'empty steps')}`,
    toConfirm.length > 0 && `Confirm ${countOf(toConfirm.length, 'ingredient', 'ingredients')}`,
    requiredGaps > 0 && missingReason(gaps),
  ].filter((r): r is string => !!r);

  return {
    copied,
    empty,
    mismatched,
    toConfirm,
    gaps,
    // Copied text is optional and stays until rewritten, so it isn't counted as left to fix.
    left: empty.length + toConfirm.length + gaps.length,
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
