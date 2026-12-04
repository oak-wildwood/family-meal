// The Vercel Function that reads a Claude recipe card's text (`POST /api/claude-card`).
//
// A card's page builds the card in the browser, so the HTML a plain fetch gets has no
// recipe in it. This function opens the card in headless Chromium and answers the card's
// visible text, the same text the owner would copy and paste. `POST /api/import` calls it
// for a Claude link and reads the text with the paste parser (src/server/import/pasted-text.ts);
// when it fails, the import falls back to asking the owner to paste the card.
//
// It is its own function so Chromium (about 65 MB) stays out of the SSR function that
// renders every recipe page. Signed-in owner only, and only claude.ai card links.

import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

// Keep in step with claudeCardUrl in src/server/import/import-recipe.ts, which builds the links.
const CARD =
  /^https:\/\/claude\.ai\/public\/artifacts\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The whole budget for loading the card and waiting for it to render, inside the function's 60 s. */
const RENDER_MS = 28_000;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  if (!CARD.test(url)) {
    res.status(400).json({ error: 'bad_url' });
    return;
  }
  if (!(await signedIn(req.headers.authorization))) {
    res.status(401).json({ error: 'signed_out' });
    return;
  }
  try {
    const text = await readCard(url);
    if (text) res.status(200).json({ text });
    else res.status(422).json({ error: 'no_card' });
  } catch (error) {
    console.error('claude card failed', error);
    res.status(502).json({ error: 'unavailable' });
  }
}

/** True when the bearer token belongs to a signed-in Supabase user (the owner). */
async function signedIn(authorization) {
  const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
  // Trimmed and without a trailing slash, as supabaseConfigFromEnv reads them for the SSR server.
  const base = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!token || !base || !anonKey) return false;
  try {
    const answer = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    return answer.ok && Boolean((await answer.json()).id);
  } catch {
    return false;
  }
}

/** The card's text once its ingredients and steps have rendered, or null if they never do. */
async function readCard(url) {
  const browser = await puppeteer.launch({
    args: await puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' }),
    executablePath: await chromium.executablePath(),
    headless: 'shell',
  });
  try {
    const page = await browser.newPage();
    // The text is all it needs; skipping pictures, video and fonts makes it faster.
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      if (['image', 'media', 'font'].includes(request.resourceType())) void request.abort();
      else void request.continue();
    });
    const deadline = Date.now() + RENDER_MS;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: RENDER_MS });
    const rendered = await page
      .waitForFunction(
        () => {
          const text = document.querySelector('main')?.innerText ?? '';
          return /\nIngredients\n/.test(text) && /\nSteps\n/.test(text);
        },
        { timeout: Math.max(1, deadline - Date.now()), polling: 250 },
      )
      .then(() => true)
      .catch(() => false);
    if (!rendered) return null;
    return await page.evaluate(() => document.querySelector('main')?.innerText ?? null);
  } finally {
    await browser.close();
  }
}
