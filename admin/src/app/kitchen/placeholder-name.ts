/**
 * What a meal with no recipe is called on screen. The captain chose "Quick meal" over the
 * design's "Go-to" (the plan for FAM-4's "Add a meal" rework). The database keeps `go_tos`.
 */
export const PLACEHOLDER_NAME = 'Quick meal';

/** The same word inside a sentence: `Add "Hot dogs" as a quick meal`. */
export const PLACEHOLDER_WORD = PLACEHOLDER_NAME.toLowerCase();

/** The plural, for headings and the Ideas chip. */
export const PLACEHOLDER_PLURAL = `${PLACEHOLDER_NAME}s`;
