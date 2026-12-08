// Stamps the built service worker with this build's id, so each deploy is a changed
// worker the browser installs and offers as an update (public/sw.js, src/shared/app-update).
// Runs after `ng build` (npm run build). The id is a hash of the built file names,
// which carry content hashes, so a build that changes nothing keeps the same id.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'dist/family-meal/browser';
const sw = join(dir, 'sw.js');
const names = readdirSync(dir)
  .filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js')
  .sort();
const id = createHash('sha256').update(names.join('\n')).digest('hex').slice(0, 12);
const source = readFileSync(sw, 'utf8');
if (!source.includes("'__BUILD__'")) throw new Error(`${sw} has no '__BUILD__' to stamp`);
writeFileSync(sw, source.replace("'__BUILD__'", `'${id}'`));
console.log(`Stamped ${sw} with build ${id}`);
