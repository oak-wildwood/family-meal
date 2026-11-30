import type { DetailField, DraftProgress } from '../../drafts/draft.model';

/** One line of the "Before it goes public" summary. */
export interface SummaryLine {
  kind: 'rewrite' | 'guess' | 'gap';
  text: string;
  sub: string;
}

const FIELD: Record<DetailField, string> = {
  prepMinutes: 'prep time',
  cookMinutes: 'cook time',
  totalMinutes: 'total time',
  servings: 'servings',
  category: 'category',
  tags: 'tags',
};

const TIMES: readonly DetailField[] = ['prepMinutes', 'cookMinutes', 'totalMinutes'];

/**
 * The summary's lines, one per field kind with anything left:
 * "2 ingredients to confirm", "Cook time and category missing",
 * "Description and 3 steps in the source's words" (optional, so it comes last).
 */
export function summaryLines(progress: DraftProgress): SummaryLine[] {
  const lines: SummaryLine[] = [];

  const guesses = progress.toConfirm.length;
  if (guesses) {
    lines.push({
      kind: 'guess',
      text: `${count(guesses, 'ingredient', 'ingredients')} to confirm`,
      sub: 'Required to publish',
    });
  }

  if (progress.gaps.length) {
    const fields = progress.gaps.map((g) => g.field);
    const required = progress.gaps.some((g) => g.required);
    lines.push({
      kind: 'gap',
      text: capitalize(`${list(fields.map((f) => FIELD[f]))} missing`),
      sub: fields.some((f) => TIMES.includes(f))
        ? 'AnyList shows the times'
        : required
          ? 'Required to publish'
          : 'Optional',
    });
  }

  const steps = progress.copied.filter((t) => t.kind === 'step').length;
  const description = progress.copied.some((t) => t.kind === 'description');
  if (description || steps) {
    const parts = [description && 'description', steps && count(steps, 'step', 'steps')].filter(
      (p): p is string => !!p,
    );
    lines.push({
      kind: 'rewrite',
      text: capitalize(`${parts.join(' and ')} in the source's words`),
      sub: 'Optional. Rewrite if you like',
    });
  }

  return lines;
}

export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function list(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
