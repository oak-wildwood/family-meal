// Renders the design boards in docs/design/import-refine/ outside the Claude Design canvas, so
// each state can be compared with its Storybook story. The boards need the canvas runtime
// (support.js) and link fm.css by a canvas URL; this swaps in the repo's fm.css, expands the
// light/dark <sc-for> loop by hand and serves the Newsreader font from node_modules instead of
// Google Fonts, so the render is offline and the same on every run.

import fs from 'node:fs';
import path from 'node:path';

const DESIGN = 'docs/design/import-refine';

/** Boards with one cell per screen state. Components.dc.html shows parts, not states. */
export const BOARDS = ['Main', 'Draft-review', 'Preview-publish', 'Drafts'];

export const THEMES = [
  { cls: 'fm-light', label: 'Light', theme: 'light' },
  { cls: 'fm-dark', label: 'Dark', theme: 'dark' },
];

/** "4b · Publish: link already taken" -> "4b-publish-link-already-taken". */
export const slugify = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** A board's HTML with both theme rows written out and fm.css inlined. */
export function boardHtml(board) {
  let html = fs.readFileSync(path.join(DESIGN, 'artboards', `${board}.dc.html`), 'utf8');
  const loop = html.match(/<sc-for[^>]*>([\s\S]*?)<\/sc-for>/);
  if (!loop) throw new Error(`${board}: no <sc-for> theme loop; the board format changed`);
  const rows = THEMES.map((t) =>
    loop[1].split('{{t.cls}}').join(t.cls).split('{{t.label}}').join(t.label),
  ).join('');
  const css = fs.readFileSync(path.join(DESIGN, 'fm.css'), 'utf8');
  // Drawn without the phone's rounded corners and shadow, to match a full-bleed story.
  const flat = '.phone{border-radius:0!important;box-shadow:none!important}';
  return html
    .replace(loop[0], rows)
    .replace('<script src="./support.js"></script>', '')
    .replace(/<link rel="stylesheet" href="\/_blob\/[^"]+">/, `<style>${css}${flat}</style>`);
}

/**
 * Answers Google Fonts requests with the self-hosted Newsreader the app uses, and blocks every
 * other outside request. Install on a Playwright page before loading a board or a story.
 */
export async function routeOffline(page, origin) {
  const fontDir = 'node_modules/@fontsource-variable/newsreader';
  const fontCss = fs
    .readFileSync(path.join(fontDir, 'opsz.css'), 'utf8')
    .replaceAll('url(./files/', 'url(https://fonts.local/');
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'fonts.googleapis.com') {
      return route.fulfill({ contentType: 'text/css', body: fontCss });
    }
    if (url.hostname === 'fonts.local') {
      const file = path.join(fontDir, 'files', path.basename(url.pathname));
      return route.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(file) });
    }
    if (
      url.protocol === 'data:' ||
      url.href.startsWith(origin ?? '\0') ||
      url.href === 'about:blank'
    ) {
      return route.continue();
    }
    return route.abort();
  });
}
