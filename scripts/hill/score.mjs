// Scores the Storybook stories for the import and refine screens (#61) against the design
// boards, for the overnight hill climb (docs/hill-climb/nightly.md).
//
//   npm run build-storybook
//   node scripts/hill/score.mjs                    # writes node_modules/.cache/hill/score.json
//   node scripts/hill/score.mjs --compare base.json # exit 0 only if better and nothing regressed
//
// For every state on the boards, in light and dark, it renders the board cell and the story
// whose name is the cell's label ("4b · Publish: link already taken"), and measures:
//
// - similarity: share of the non-background pixels (in either image) that match the board,
//   after a light blur, with each 40px band of the board matched where it fits best within
//   24px (see similarity()), so the board's device chrome and ordinary design drift don't count
//   as misses. 0 to 1; a missing story is 0. This is what the climb raises.
// - gates, each a count that must never exceed the board's own count for that cell:
//   axe violations, horizontal overflow at 360px, targets under 44px, inputs under 16px.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { BOARDS, THEMES, boardHtml, routeOffline, slugify } from './boards.mjs';

const OUT = 'node_modules/.cache/hill';
// States Oak has accepted as close enough to the design, by `slug.theme`. The climb doesn't
// target them; they still count in the total, and Chromatic keeps them from drifting.
const ACCEPTED = 'docs/hill-climb/accepted.json';
const STATIC = 'storybook-static';
const args = process.argv.slice(2);
const compareWith = args.includes('--compare') ? args[args.indexOf('--compare') + 1] : null;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

// Playwright isn't a dependency: the cloud image and most dev machines have it globally.
async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return import(pathToFileURL(path.join(root, 'playwright', 'index.mjs')).href);
  }
}

const require = createRequire(import.meta.url);
let axePath; // resolved in main(), so a missing install is reported, not thrown at load

/** Counts the hard-requirement breaks inside `rootSelector` (AGENTS.md: phone first). */
async function gates(page, rootSelector) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (sel) => {
    const root = document.querySelector(sel);
    const ax = await window.axe.run(root, {
      resultTypes: ['violations'],
      // Board cells sit in a canvas page; page-level rules only make sense for a real page.
      rules: {
        region: { enabled: false },
        'landmark-one-main': { enabled: false },
        'page-has-heading-one': { enabled: false },
      },
    });
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const interactive = [
      ...root.querySelectorAll(
        'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=checkbox], [role=switch], [tabindex]:not([tabindex="-1"])',
      ),
    ].filter(visible);
    // Inline links in running text are exempt from the target size (WCAG 2.5.8).
    const inText = (el) => el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    const small = interactive.filter((el) => {
      if (inText(el)) return false;
      // A control inside a label counts the label as its target.
      const target = el.closest('label') ?? el;
      const r = target.getBoundingClientRect();
      return r.width < 43.5 || r.height < 43.5;
    });
    const fields = [
      ...root.querySelectorAll(
        'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea',
      ),
    ].filter(visible);
    const tinyInputs = fields.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16);
    const describe = (el) =>
      `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
    return {
      axe: ax.violations.reduce((n, v) => n + v.nodes.length, 0),
      overflow:
        sel === 'body' && document.scrollingElement.scrollWidth > window.innerWidth + 0.5 ? 1 : 0,
      smallTargets: small.length,
      smallInputs: tinyInputs.length,
      details: {
        axe: ax.violations.map((v) => `${v.id} x${v.nodes.length}: ${v.help}`),
        smallTargets: small.slice(0, 8).map(describe),
        smallInputs: tinyInputs.slice(0, 8).map(describe),
      },
    };
  }, rootSelector);
}

/**
 * Share of matching pixels between the board (a) and the story (b), measured at two blurs.
 * Only pixels that aren't page background in either image count; otherwise an almost empty
 * story would score high on background alone.
 *
 * The comparison tolerates the ordinary drift between a design and its build. The boards draw a
 * 28px status bar and a 30px home bar (fm.css) that the app leaves to env(safe-area-inset-*),
 * so a screen that is right can still sit 16px higher than its board, and its bottom bar 10px
 * lower. Pixel for pixel that reads as a near-total miss. So the board is cut into horizontal
 * bands, and each band is matched where it fits best in the story within a small window
 * (ALIGN_Y, ALIGN_X). A missing, extra, resized or restyled element still costs what it did; a
 * block that is only nudged doesn't.
 */
const BAND = 40;
const ALIGN_Y = 24;
const ALIGN_X = 4;

async function similarity(aPng, bPng) {
  const { width, height } = await sharp(aPng).metadata();
  const raw = (png, sigma) =>
    sharp(png).resize(width, height, { fit: 'fill' }).blur(sigma).removeAlpha().raw().toBuffer();
  const [a1, b1, a8, b8] = await Promise.all([
    raw(aPng, 1),
    raw(bPng, 1),
    raw(aPng, 8),
    raw(bPng, 8),
  ]);
  const img = (buf) => ({ buf, width, height });
  // Offsets come from the fine pass and are reused for the coarse one, so both compare the
  // same placement.
  const fine = img(a1);
  const bg = background(fine);
  const offsets = align(fine, img(b1), bg);
  // Half fine detail, half layout: the coarse pass still rewards a block that is in roughly the
  // right place, so the climb has a slope to follow before the details line up.
  return (
    match(fine, img(b1), bg, offsets) / 2 +
    match(img(a8), img(b8), background(img(a8)), offsets) / 2
  );
}

/** The board's background: its most common color. */
function background({ buf }) {
  const counts = new Map();
  for (let i = 0; i < buf.length; i += 3) {
    const key = (buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const bgKey = [...counts.entries()].sort((p, q) => q[1] - p[1])[0][0];
  return [bgKey >> 16, (bgKey >> 8) & 255, bgKey & 255];
}

const far = (buf, i, c) =>
  Math.max(Math.abs(buf[i] - c[0]), Math.abs(buf[i + 1] - c[1]), Math.abs(buf[i + 2] - c[2])) > 24;

/**
 * Counts content and matching pixels for the board rows [y0, y1) against the story moved by
 * (dx, dy). A story pixel outside the image counts as background. `step` samples every nth
 * pixel, for the alignment search.
 */
function band(a, b, bg, y0, y1, dx, dy, step = 1) {
  const { width, height } = a;
  let content = 0;
  let same = 0;
  for (let y = y0; y < y1; y += step) {
    const by = y + dy;
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 3;
      const bx = x + dx;
      const inside = by >= 0 && by < height && bx >= 0 && bx < width;
      const j = inside ? (by * width + bx) * 3 : -1;
      const boardContent = far(a.buf, i, bg);
      const storyContent = inside && far(b.buf, j, bg);
      if (!boardContent && !storyContent) continue;
      content++;
      if (inside ? !far(a.buf, i, [b.buf[j], b.buf[j + 1], b.buf[j + 2]]) : !boardContent) same++;
    }
  }
  return { content, same };
}

/** For each board band, the story offset that matches it best (nearest to zero on a tie). */
function align(a, b, bg) {
  const offsets = [];
  for (let y0 = 0; y0 < a.height; y0 += BAND) {
    const y1 = Math.min(y0 + BAND, a.height);
    let best = { dx: 0, dy: 0, score: -Infinity, cost: Infinity };
    for (let dy = -ALIGN_Y; dy <= ALIGN_Y; dy++) {
      for (let dx = -ALIGN_X; dx <= ALIGN_X; dx += 2) {
        const { content, same } = band(a, b, bg, y0, y1, dx, dy, 2);
        const score = same - (content - same);
        const cost = Math.abs(dy) + Math.abs(dx);
        if (score > best.score || (score === best.score && cost < best.cost))
          best = { dx, dy, score, cost };
      }
    }
    offsets.push({ y0, y1, dx: best.dx, dy: best.dy });
  }
  return offsets;
}

function match(a, b, bg, offsets) {
  let content = 0;
  let same = 0;
  for (const { y0, y1, dx, dy } of offsets) {
    const r = band(a, b, bg, y0, y1, dx, dy);
    content += r.content;
    same += r.same;
  }
  return content ? same / content : 1;
}

function serve(dir) {
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.jpg': 'image/jpeg',
  };
  const server = http.createServer((req, res) => {
    const root = path.resolve(dir);
    const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p !== root && !p.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(p, (err, body) => {
      if (err) return res.writeHead(404).end();
      res
        .writeHead(200, { 'content-type': types[path.extname(p)] ?? 'application/octet-stream' })
        .end(body);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function main() {
  axePath = require.resolve('axe-core/axe.min.js');
  if (!fs.existsSync(path.join(STATIC, 'index.json'))) {
    throw new Error(`No ${STATIC}/index.json. Run npm run build-storybook first.`);
  }
  const stories = Object.values(
    JSON.parse(fs.readFileSync(path.join(STATIC, 'index.json'), 'utf8')).entries,
  ).filter((e) => e.type === 'story');
  const storyBySlug = new Map(stories.map((s) => [slugify(s.name), s]));

  fs.mkdirSync(path.join(OUT, 'refs'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
  const server = await serve(STATIC);
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const states = [];

  try {
    // 1. Reference images and the board's own gate counts.
    const boardPage = await browser.newPage({ viewport: { width: 4000, height: 2400 } });
    await routeOffline(boardPage);
    for (const board of BOARDS) {
      await boardPage.setContent(boardHtml(board), { waitUntil: 'networkidle' });
      await boardPage.evaluate(() => document.fonts.ready);
      const rows = await boardPage.$$('.theme-row');
      for (const [i, row] of rows.entries()) {
        const theme = THEMES[i].theme;
        const cells = await row.$$('.cell');
        for (const [j, cell] of cells.entries()) {
          const label = (await cell.$eval('.cell-label', (e) => e.textContent)).trim();
          const slug = slugify(label);
          if (only && !slug.startsWith(only)) continue;
          const phone = await cell.$('.phone');
          const box = await phone.boundingBox();
          const ref = path.join(OUT, 'refs', `${slug}.${theme}.png`);
          await phone.screenshot({ path: ref });
          await boardPage.evaluate(
            ([r, c]) =>
              document
                .querySelectorAll('.theme-row')
                [r].querySelectorAll('.cell')
                [c].querySelector('.phone')
                .setAttribute('data-hill', 'cell'),
            [i, j],
          );
          const allowed = await gates(boardPage, '[data-hill=cell]');
          await boardPage.evaluate(() =>
            document.querySelector('[data-hill]').removeAttribute('data-hill'),
          );
          states.push({
            board,
            label,
            slug,
            theme,
            ref,
            width: Math.round(box.width),
            height: Math.round(box.height),
            allowed,
          });
        }
      }
    }

    // 2. The matching story, in the same theme and size.
    const page = await browser.newPage();
    await routeOffline(page, origin);
    for (const s of states) {
      const story = storyBySlug.get(s.slug);
      if (!story) {
        Object.assign(s, { story: null, similarity: 0, gates: null });
        continue;
      }
      await page.setViewportSize({ width: s.width, height: s.height });
      await page.goto(
        `${origin}iframe.html?id=${story.id}&viewMode=story&globals=theme:${s.theme}`,
        { waitUntil: 'networkidle' },
      );
      await page
        .waitForSelector('#storybook-root > *, #root-inner > *', { timeout: 15000 })
        .catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      const shot = path.join(OUT, 'shots', `${s.slug}.${s.theme}.png`);
      await page.screenshot({ path: shot });
      s.story = story.id;
      s.shot = shot;
      s.similarity = await similarity(s.ref, shot);
      s.gates = await gates(page, 'body');
    }
  } finally {
    await browser.close();
    server.close();
  }

  // A gate breaks when a story's count is above what its board cell itself has.
  for (const s of states) {
    s.broken = s.gates
      ? ['axe', 'overflow', 'smallTargets', 'smallInputs'].filter(
          (k) => s.gates[k] > (s.allowed[k] ?? 0),
        )
      : [];
  }
  const accepted = new Set(
    fs.existsSync(ACCEPTED) ? JSON.parse(fs.readFileSync(ACCEPTED, 'utf8')).accepted : [],
  );
  for (const s of states) s.accepted = accepted.has(`${s.slug}.${s.theme}`);
  const total = (100 * states.reduce((n, s) => n + s.similarity, 0)) / states.length;
  const result = {
    total: Number(total.toFixed(3)),
    present: states.filter((s) => s.story).length,
    states: states.length,
    broken: states.reduce((n, s) => n + s.broken.length, 0),
    accepted: states.filter((s) => s.accepted).length,
    results: states.map(({ ref, shot, ...s }) => ({
      ...s,
      similarity: Number(s.similarity.toFixed(4)),
    })),
  };
  fs.writeFileSync(path.join(OUT, 'score.json'), JSON.stringify(result, null, 2));

  console.log(
    `score ${result.total} · ${result.present}/${result.states} story renders · ${result.broken} gate breaks · ${result.accepted} accepted`,
  );
  // Targets: accepted states only come back if a gate broke on them.
  const worst = result.results
    .filter((s) => !s.accepted || s.broken.length)
    .sort((a, b) => a.similarity - b.similarity)
    .slice(0, 8);
  for (const s of worst) {
    console.log(
      `  ${s.similarity.toFixed(3)}  ${s.theme.padEnd(5)}  ${s.label}${s.story ? '' : '  (no story)'}${s.broken.length ? '  BROKEN: ' + s.broken.join(', ') : ''}`,
    );
  }
  console.log(
    `Images: ${OUT}/refs (board) and ${OUT}/shots (story). Full report: ${OUT}/score.json`,
  );

  if (compareWith)
    process.exitCode = compare(JSON.parse(fs.readFileSync(compareWith, 'utf8')), result);
}

/** 0 when `next` is better than `base` and no gate got worse anywhere; 1 otherwise. */
function compare(base, next) {
  const reasons = [];
  const before = new Map(base.results.map((s) => [`${s.slug}.${s.theme}`, s]));
  for (const s of next.results) {
    const b = before.get(`${s.slug}.${s.theme}`);
    const newlyBroken = s.broken.filter(
      (k) => !b?.broken?.includes(k) || s.gates[k] > (b.gates?.[k] ?? 0),
    );
    if (newlyBroken.length)
      reasons.push(`${s.theme} "${s.label}": ${newlyBroken.join(', ')} got worse`);
    if (b?.story && !s.story) reasons.push(`${s.theme} "${s.label}": story disappeared`);
  }
  // Fixing a broken gate is worth keeping even when it costs a little similarity (a target
  // grown to 44px moves pixels); anything else has to raise the score.
  const fixedGates = next.broken < base.broken && next.total >= base.total - 0.25;
  if (!fixedGates && next.total < base.total + 0.05)
    reasons.push(`score ${base.total} -> ${next.total}: not better by 0.05`);
  if (reasons.length) {
    console.log('REJECT\n  ' + reasons.join('\n  '));
    return 1;
  }
  console.log(`KEEP: ${base.total} -> ${next.total}`);
  return 0;
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 2;
});
