import { ImportedRecipe } from './recipe-ld';

/**
 * Reads recipe text pasted on the "paste the recipe text" screen: a name, then
 * "Ingredients" and "Steps" (or "Method", "Directions", "Instructions") sections.
 * Whatever it can't place is left for the owner to fill in on the draft; it returns
 * null only when it can't find ingredients and steps at all.
 */

const INGREDIENTS = /^(ingredients?|you(?:'|’)ll need|what you need)\s*:?$/i;
const STEPS = /^(steps?|method|directions?|instructions?|preparation|how to make it)\s*:?$/i;
const NOTES = /^(notes?|tips?)\s*:?$/i;
const SERVES = /^(?:serves|servings|yield|makes)\s*:?\s*(\d+)/i;
const TIME = /^(prep(?:aration)?|cook(?:ing)?|total)(?:\s+time)?\s*:?\s*(.+)$/i;

export function parsePastedRecipe(text: string): ImportedRecipe | null {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim());

  let section: 'intro' | 'ingredients' | 'steps' | 'notes' = 'intro';
  let name: string | null = null;
  const intro: string[] = [];
  const ingredients: string[] = [];
  const steps: string[] = [];
  const times: Record<'prep' | 'cook' | 'total', number | null> = {
    prep: null,
    cook: null,
    total: null,
  };
  let servings: number | null = null;

  for (const line of lines) {
    if (!line) continue;
    if (INGREDIENTS.test(line)) {
      section = 'ingredients';
      continue;
    }
    if (STEPS.test(line)) {
      section = 'steps';
      continue;
    }
    if (NOTES.test(line)) {
      section = 'notes';
      continue;
    }

    const serves = line.match(SERVES);
    if (serves && section !== 'steps') {
      servings = Number(serves[1]);
      continue;
    }
    const time = line.match(TIME);
    if (time && section !== 'steps') {
      const minutes = readMinutes(time[2]);
      if (minutes != null) {
        const key = time[1].toLowerCase().startsWith('prep')
          ? 'prep'
          : time[1].toLowerCase().startsWith('cook')
            ? 'cook'
            : 'total';
        times[key] = minutes;
        continue;
      }
    }

    if (section === 'intro') {
      if (!name) name = line.replace(/^#+\s*/, '');
      else intro.push(line);
    } else if (section === 'ingredients') {
      // A sub-heading ("For the dressing:") isn't a line to buy.
      if (/:$/.test(line) && !/\d/.test(line)) continue;
      ingredients.push(line.replace(/^[-•*▢□]\s*/, ''));
    } else if (section === 'steps') {
      const step = line.replace(/^(?:\d+[.)]|step \d+[:.]?|[-•*])\s*/i, '').trim();
      if (step) steps.push(step);
    }
  }

  if (!name || ingredients.length === 0 || steps.length === 0) return null;
  return {
    name,
    description: intro.join(' ') || null,
    ingredients,
    steps: steps.map((s) => ({ text: s })),
    servings,
    prepMinutes: times.prep,
    cookMinutes: times.cook,
    totalMinutes:
      times.total ?? (times.prep != null && times.cook != null ? times.prep + times.cook : null),
    category: null,
  };
}

/** "10 minutes", "1 hour 15 min", "1 hr", "45 mins" to minutes. */
export function readMinutes(value: string): number | null {
  const h = value.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  const m = value.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (!h && !m) return null;
  return Math.round(Number(h?.[1] ?? 0) * 60 + Number(m?.[1] ?? 0));
}
