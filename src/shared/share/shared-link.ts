/** What the Android share sheet hands /share (the manifest's `share_target` params). */
export interface ShareParams {
  url?: string | null;
  title?: string | null;
  text?: string | null;
}

export interface SharedLink {
  /** The shared http(s) link, or null when the share held none. */
  url: string | null;
  /** A label for the link: the shared title, or the text around the link. */
  title: string | null;
}

const LINK = /https?:\/\/[^\s<>"]+/i;

/**
 * Pulls the link out of a share. Android apps disagree on where it goes: Chrome
 * fills `url`, but many apps leave `url` empty and put "Title https://…" in `text`.
 */
export function readShare({ url, title, text }: ShareParams): SharedLink {
  const found = [url, text, title]
    .map((v) => v?.match(LINK)?.[0].replace(/[).,;!?]+$/, ''))
    .find((v): v is string => !!v && isHttp(v));
  const label = [title?.trim(), textAround(text)].find((v): v is string => !!v && v !== found);
  return { url: found ?? null, title: label ?? null };
}

/**
 * The words of `text` with its link taken out, along with the brackets and punctuation
 * that held it: "Try this (https://…)." gives "Try this", not "Try this ().".
 */
function textAround(text?: string | null): string | undefined {
  const raw = text?.match(LINK)?.[0];
  const rest = raw ? text!.replace(raw, '') : text;
  return rest
    ?.replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/[\s:,;.!?–—([-]+$/, '')
    .replace(/^[\s:,;–—-]+/, '');
}

/**
 * The in-app path when the link is one of this site's own recipes, so sharing a
 * recipe back into the app opens it instead of offering to import it.
 */
export function ownRecipePath(url: string, origins: readonly string[]): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!origins.includes(parsed.origin)) return null;
  const m = parsed.pathname.match(/^\/recipes\/([a-z0-9-]+)(\/cook)?\/?$/);
  return m ? `/recipes/${m[1]}${m[2] ?? ''}` : null;
}

function isHttp(v: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}
