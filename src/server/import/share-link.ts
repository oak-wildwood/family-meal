/**
 * Google's share sheet hands over `https://share.google/<id>` instead of the page's own
 * link. Saved as it is, the recipe would credit "share.google" and the same page shared
 * twice would import twice, so the import swaps it for the link it points to.
 */
export function isGoogleShareLink(url: string): boolean {
  try {
    return new URL(url).hostname === 'share.google';
  } catch {
    return false;
  }
}

/** The hosts a share link passes through (share.google, then google.com) on its way out. */
export function isGoogleShareHop(url: URL): boolean {
  return /^(share\.google|(www\.)?google\.com)$/.test(url.hostname);
}
