// The overnight hill climb's fence (docs/hill-climb/nightly.md). Fails when the branch, compared
// with origin/main, touches anything outside the import screens, or grows past the size limit.
//
//   node scripts/hill/guard.mjs
//
// The allowlist is the point: the climb may change the screens it is scored on, never the
// scorer, the design boards it is scored against, the Storybook setup that renders them, the
// rules in AGENTS.md, CI, or any other part of the app.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ALLOWED = [
  /^src\/app\/import\//, // the import and refine screens and their stories
  /^src\/storybook\/import-[\w-]+\.ts$/, // invented fixtures for those stories
];
const MAX_CHANGED_LINES = 20_000; // Oak's ceiling is 100k; a night's PR should be far below it.

execSync('git fetch --quiet origin main');
const base = execSync('git merge-base origin/main HEAD', { encoding: 'utf8' }).trim();
const numstat = execSync(`git diff --numstat --no-renames ${base}`, { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [add, del, file] = line.split('\t');
    return { file, lines: (Number(add) || 0) + (Number(del) || 0) };
  });
const untracked = execSync('git ls-files --others --exclude-standard', { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((file) => ({ file, lines: readFileSync(file, 'utf8').split('\n').length }));

const outside = [...numstat, ...untracked].filter(
  ({ file }) => !ALLOWED.some((re) => re.test(file)),
);
const total = [...numstat, ...untracked].reduce((n, f) => n + f.lines, 0);

const problems = [];
if (outside.length)
  problems.push(`outside the fence:\n    ${outside.map((f) => f.file).join('\n    ')}`);
if (total > MAX_CHANGED_LINES)
  problems.push(`${total} changed lines, over the ${MAX_CHANGED_LINES} limit`);

if (problems.length) {
  console.error(`guard: FAIL\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`guard: ok (${numstat.length} files, ${total} changed lines)`);
