// Stamps each built service worker with its build's id, so each deploy is a changed worker
// the browser installs and offers as an update (public/sw.js and admin/public/sw.js, with
// src/shared/app-update). Runs after `ng build` (npm run build). The id is a hash of the
// built file names, which carry content hashes, so a build that changes nothing keeps its id.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

for (const dir of ['dist/family-meal/browser', 'dist/family-meal/browser/admin']) {
  const sw = join(dir, 'sw.js');
  if (!existsSync(sw)) throw new Error(`${sw} is missing`);
  const names = readdirSync(dir)
    .filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js')
    .sort();
  const id = createHash('sha256').update(names.join('\n')).digest('hex').slice(0, 12);
  const source = readFileSync(sw, 'utf8');
  if (!source.includes("'__BUILD__'")) throw new Error(`${sw} has no '__BUILD__' to stamp`);
  writeFileSync(sw, source.replace("'__BUILD__'", `'${id}'`));
  console.log(`Stamped ${sw} with build ${id}`);
}
