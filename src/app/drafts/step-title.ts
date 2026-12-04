/**
 * Splits a step's short lead-in into its title: "Make the peanut crisp: Stir the chopped
 * peanuts…" becomes the title "Make the peanut crisp" and the text "Stir the chopped
 * peanuts…". Only a short lead-in (up to eight words, no full stop before the colon) is a
 * title, and "Step 2:" isn't one. Anything else comes back as the text alone.
 *
 * Used by every import (`toDraft`) and by the draft screen when a step's text is edited
 * while its title is empty.
 */
export function splitStepTitle(step: string): { title?: string; text: string } {
  const m = step.trim().match(/^([^:.\n]{2,60}):\s+(\S[\s\S]*)$/);
  if (!m) return { text: step };
  const title = m[1].trim();
  if (title.split(/\s+/).length > 8 || /^step\s*\d+$/i.test(title)) return { text: step };
  return { title, text: m[2].trim() };
}
