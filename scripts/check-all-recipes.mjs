#!/usr/bin/env node
// Checks every recipe in the database, plus Home and an unknown slug, against a
// running SSR server (scripts/lib/ssr-check.mjs). Run after `npx ng build`.
// Exits 1 if anything fails.
//
//   node scripts/check-all-recipes.mjs [--local] [--server <url>]
import { parseArgs, run } from './lib/ssr-check.mjs';

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.slugs.length) {
    console.error('usage: check-all-recipes.mjs [--local] [--server <url>]');
    process.exit(2);
  }
  process.exit(await run(opts, { all: true }));
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exit(1);
}
