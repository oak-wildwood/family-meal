/** A qualifier the step needs to keep ("Note: don't overmix"), not a title. */
const LABEL = /^(?:notes?|tips?|optional|important|warning|caution|hint|variation|to serve)$/i;

/**
 * Splits a step's short lead-in into its title: "Make the peanut crisp: Stir the chopped
 * peanuts…" becomes the title "Make the peanut crisp" and the text "Stir the chopped
 * peanuts…". Only a short lead-in (up to eight words, no full stop before the colon) is a
 * title, and neither "Step 2:" nor a label like "Note:" is one. Anything else comes back
 * as the text alone.
 *
 * Used by every import (`toDraft`) and by the draft screen when a step's text is edited
 * while its title is empty.
 */
export function splitStepTitle(step: string): { title?: string; text: string } {
  const m = step.trim().match(/^([^:.\n]{2,60}):\s+(\S[\s\S]*)$/);
  if (!m) return { text: step };
  const title = m[1].trim();
  if (title.split(/\s+/).length > 8 || /^step\s*\d+$/i.test(title) || LABEL.test(title))
    return { text: step };
  return { title, text: m[2].trim() };
}
