#!/usr/bin/env node
// Checks one recipe's page the way AnyList sees it: the HTML the SSR server sends,
// no JavaScript. Run after `npx ng build`. Exits 1 on any failure.
//
//   node scripts/check-recipe.mjs <slug> [--local] [--server <url>]
//
// See scripts/lib/ssr-check.mjs for where the recipes and the server come from.
import { parseArgs, run } from './lib/ssr-check.mjs';

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.slugs.length !== 1) {
    console.error('usage: check-recipe.mjs <slug> [--local] [--server <url>]');
    process.exit(2);
  }
  process.exit(await run(opts, { all: false }));
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exit(1);
}
