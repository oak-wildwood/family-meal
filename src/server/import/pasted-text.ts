import { splitStepTitle } from '@shared/drafts/step-title';
import { splitIngredientLine } from './ingredient-line';
import { ImportedRecipe } from './recipe-ld';

/**
 * Reads recipe text pasted on the "paste the recipe text" screen: a name, then
 * "Ingredients" and "Steps" (or "Method", "Directions", "Instructions") sections.
 * Whatever it can't place is left for the owner to fill in on the draft; it returns
 * null only when it can't find ingredients and steps at all.
 *
 * It also reads the text copied from a Claude recipe card, whose page builds the card
 * in the browser, so the server can't read it from the link. The card puts each step
 * number and each timer on a line of its own, splits "12" from "servings", and repeats
 * whole ingredient lines inside the steps.
 */

const INGREDIENTS = /^(ingredients?|you(?:'|’)ll need|what you need)\s*:?$/i;
const STEPS = /^(steps?|method|directions?|instructions?|preparation|how to make it)\s*:?$/i;
const NOTES = /^(notes?|tips?)\s*:?$/i;
const SERVES = /^(?:serves|servings|yield|makes)\s*:?\s*(\d+)/i;
const TIME = /^(prep(?:aration)?|cook(?:ing)?|total)(?:\s+time)?\s*:?\s*(.+)$/i;
/** "12 servings", or "12" with "servings" on the next line, as a Claude card shows it. */
const COUNT_SERVINGS = /^(\d+)\s*(?:servings?|portions?)$/i;
const SERVINGS_WORD = /^(?:servings?|portions?)$/i;
/** A step number on a line of its own. */
const STEP_NUMBER = /^\d{1,2}$/;
/** A timer's countdown ("07:00"). */
const TIMER = /^\d{1,2}:\d{2}(?::\d{2})?$/;
/** A timer at the end of a step in a card's copied text ("⏱ 6m 30s"). */
const TRAILING_TIMER = /\s*⏱\s*(?:\d+\s*[hms]\s*)+$/i;
/** A step's number at the start of its line ("2.", "2.Stir" or "Step 2:"), not "2.5 cups". */
const LISTED_STEP = /^(?:\d+[.)]|step \d+[:.]?)(?:\s+|$|(?=[a-z]))/i;
/** A word a title can't end on, since the sentence carries on past it. */
const RUNS_ON = /^(?:a|an|the|and|or|with|to|of|in|into|on|onto|for|from|over|until|by|at)$/i;
/** Card chrome around the recipe, and the bare domains of the sources Claude searched. */
const CHROME = /^(content is user-generated and unverified\.?|start cooking)$/i;
const DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;
const END = /^results from the web$/i;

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

  let numberedSteps = false;
  /** Steps that start "1." and may run on over unnumbered lines. */
  let listedSteps = false;
  /** True while the last listed step is only its first line, which may be its title. */
  let headOnly = false;
  for (const [i, line] of lines.entries()) {
    if (!line) continue;
    if (END.test(line)) break;
    if (CHROME.test(line) || TIMER.test(line)) continue;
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

    if (section !== 'steps') {
      const serves = line.match(SERVES) ?? line.match(COUNT_SERVINGS);
      if (serves) {
        servings = Number(serves[1]);
        continue;
      }
      if (/^\d+$/.test(line) && SERVINGS_WORD.test(nextLine(lines, i))) {
        servings = Number(line);
        continue;
      }
      if (SERVINGS_WORD.test(line) && servings != null) continue;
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
      else if (line !== name && !DOMAIN.test(line) && !/^\d+$/.test(line)) intro.push(line);
    } else if (section === 'ingredients') {
      // A sub-heading ("For the dressing:") isn't a line to buy.
      if (/:$/.test(line) && !/\d/.test(line)) continue;
      ingredients.push(line.replace(/^[-•*▢□]\s*/, ''));
    } else if (section === 'steps') {
      if (STEP_NUMBER.test(line)) {
        // A card's step: its number, then its text over one or more lines.
        numberedSteps = true;
        steps.push('');
        continue;
      }
      if (numberedSteps && steps.length > 0) {
        steps[steps.length - 1] = joinLines(steps[steps.length - 1], line);
        continue;
      }
      const text = line.replace(TRAILING_TIMER, '');
      if (LISTED_STEP.test(text)) {
        // "2. Prep bok choy", with the step's text on the lines below it.
        // A number on its own line ("2.") starts a step whose text is the next line.
        listedSteps = true;
        const step = text.replace(LISTED_STEP, '').trim();
        headOnly = step !== '';
        steps.push(step);
        continue;
      }
      if (listedSteps && steps.length > 0) {
        const last = steps[steps.length - 1];
        // A sub-list under a step ("- Whisk the soy sauce") is the step's text.
        const text = line.replace(TRAILING_TIMER, '').replace(/^[-•*]\s*/, '');
        // A short first line with no full stop, then a new sentence, is the step's title:
        // "Prep bok choy: Trim…". A line that runs on ("and grease the pan") joins it.
        steps[steps.length - 1] =
          headOnly && isTitle(last) && /^[A-Z]/.test(text)
            ? `${last}: ${text}`
            : joinLines(last, text);
        headOnly = false;
        continue;
      }
      const step = text.replace(/^[-•*]\s*/, '').trim();
      if (step) steps.push(step);
    }
  }

  if (!name || ingredients.length === 0 || steps.length === 0) return null;
  return {
    name,
    description: intro.join(' ') || null,
    ingredients,
    steps: steps
      .filter((s) => s)
      .map((s) => {
        const text = shortenIngredientLines(s, ingredients);
        return numberedSteps || listedSteps ? splitStepTitle(text) : { text };
      }),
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

/**
 * A step's first line that reads as a title ("Prep bok choy"): a few words, with no
 * amount, sentence end or colon. "Preheat the oven to 400°F" is a step, not a title.
 */
function isTitle(line: string): boolean {
  const words = line.split(/\s+/);
  return (
    words.length <= 6 &&
    !/\d/.test(line) &&
    !/[.!?:;,]/.test(line) &&
    // "Toss the noodles with" runs on into its next line.
    !RUNS_ON.test(words[words.length - 1])
  );
}

function nextLine(lines: readonly string[], i: number): string {
  for (let j = i + 1; j < lines.length; j++) if (lines[j]) return lines[j];
  return '';
}

/** Joins a step's lines, closing up the gaps a timer leaves ("(7 minutes" and ")"). */
function joinLines(before: string, line: string): string {
  if (!before) return line;
  return /^[),.;:]/.test(line) || /\($/.test(before) ? before + line : `${before} ${line}`;
}

/**
 * A Claude card repeats each whole ingredient line inside the steps ("Melt 7/8 cup butter,
 * melted and cooled (14 Tbsp, ~200 g) and let it cool"). Each repeat becomes the
 * ingredient's name ("Melt the butter and let it cool"), so the step's amounts can't
 * disagree with the ingredient list.
 */
export function shortenIngredientLines(step: string, ingredients: readonly string[]): string {
  let text = step;
  for (const line of [...ingredients].sort((a, b) => b.length - a.length)) {
    const name = ingredientCore(line);
    if (!name || line.length < 8) continue;
    // Not inside a longer amount: "1/2 cup sugar" is no match in "1 1/2 cup sugar".
    const pattern = new RegExp(`(?<![\\w/.])(?<!\\d )${escapeRegExp(line)}`, 'g');
    text = text.replace(pattern, (_match, offset: number, whole: string) => {
      const before = whole.slice(0, offset);
      if (/\bthe\s*$/i.test(before)) return name;
      const startsSentence = /(^|[.!?]\s+)$/.test(before);
      return `${startsSentence ? 'The' : 'the'} ${name}`;
    });
  }
  return text;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "1 3/4 cups brown sugar, firmly packed (~375 g)" → "brown sugar". */
function ingredientCore(line: string): string | null {
  const split = splitIngredientLine(line);
  if (split.qty === undefined) return null;
  const core = split.item.split(/[,(]/)[0].trim();
  return core || null;
}
