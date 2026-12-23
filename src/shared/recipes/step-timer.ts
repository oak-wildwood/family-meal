/**
 * A step's timer. Imports and older recipes store none, so a step without one gets its
 * time from its own words: "simmer until tender, about 25 minutes" offers 25 minutes.
 */
import { Step } from './recipe.model';
import { parseQuantity } from './scaling/step-tokens';

/** Number words recipes spell out. Anything else is written in digits. */
const WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  'forty-five': 45,
  sixty: 60,
};

const AMOUNT = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+\s*[½⅓⅔¼¾]|\d+(?:\.\d+)?|[½⅓⅔¼¾]|${Object.keys(WORDS).join('|')}`;
const HOURS = String.raw`(?:hours?|hrs?)\b`;
const MINUTES = String.raw`(?:minutes?|mins?)\b`;
const MORE = String.raw`(?:(?:more|additional|full)\s+)?`;

/** "8 minutes", "6 to 8 minutes" (the upper end), "1 hour and 15 minutes", "10-minute". */
const TIME = new RegExp(
  String.raw`(?<![\w./])(?:(?:${AMOUNT})\s*(?:-|–|—|to|or)\s*)?(${AMOUNT})[\s-]*${MORE}` +
    String.raw`(?:(${HOURS})(?:\s*(?:and\s+)?(${AMOUNT})[\s-]*${MINUTES})?|${MINUTES})`,
  'gi',
);
const HALF_HOUR = /\bhalf(?:\s+an|\s+a|-an|-a)?[\s-]+hour\b/gi;
const AN_HOUR = /(?<!\bhalf\s)\ban\s+hour(\s+and\s+a\s+half)?\b/gi;

/** Times that say when or how often, not how long: "every 5 minutes", "keeps up to 2 hours". */
const NOT_BEFORE = /\b(?:every|up to|within|last|final|first)\s+(?:the\s+)?$/i;
const NOT_AFTER = /^\s*(?:before|ahead|ago|earlier|in advance|per (?:pound|lb))\b/i;

/**
 * Minutes to offer a timer for, or undefined when the step names no time. A stored 0 means
 * no timer, for a step whose words name a time that isn't a wait.
 */
export function stepTimerMinutes(step: Step): number | undefined {
  return step.timerMinutes ?? minutesInText(step.text);
}

/**
 * The longest time in the text. A step has one timer, and in "brown for 3 minutes, then
 * simmer for 25" the long wait is the one you walk away from.
 */
function minutesInText(text: string): number | undefined {
  const found: number[] = [];
  const add = (match: RegExpMatchArray, minutes: number) => {
    const at = match.index ?? 0;
    if (NOT_BEFORE.test(text.slice(0, at)) || NOT_AFTER.test(text.slice(at + match[0].length)))
      return;
    if (minutes > 0) found.push(minutes);
  };
  for (const m of text.matchAll(TIME)) {
    const amount = readAmount(m[1]);
    add(m, m[2] ? Math.round(amount * 60) + (m[3] ? readAmount(m[3]) : 0) : amount);
  }
  for (const m of text.matchAll(HALF_HOUR)) add(m, 30);
  for (const m of text.matchAll(AN_HOUR)) add(m, m[1] ? 90 : 60);
  return found.length ? Math.max(...found) : undefined;
}

function readAmount(text: string): number {
  return WORDS[text.toLowerCase()] ?? parseQuantity(text) ?? 0;
}
