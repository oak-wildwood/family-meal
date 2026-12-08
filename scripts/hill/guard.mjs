// The overnight hill climb's fence (docs/hill-climb/nightly.md). Fails when the branch, compared
// with origin/main, touches anything outside the import screens, or grows past the size limit.
//
//   node scripts/hill/guard.mjs            while climbing, and before opening the PR
//   node scripts/hill/guard.mjs --review   for the fixes after a Flytrap review
//
// The allowlist is the point: the climb may change the screens it is scored on, never the
// scorer, the design boards it is scored against, the Storybook setup that renders them, the
// rules in AGENTS.md, CI, or any other part of the app.
//
// The size limit is the one Flytrap enforces: it refuses a pull request whose diff is over 100,000
// characters (after it drops lockfiles and generated paths, none of which are inside the fence).
// Changed lines are a poor stand-in: one night's PR had 4,055 lines and 134,555 characters. So
// this measures the unified diff itself, counting new untracked files the way they will look once
// committed. The climb stops at 85k, so a round of review fixes still fits; with --review the
// fixes may take the diff to 95k, still under the cap. On that night's branch this count came
// out 47 characters above Flytrap's, so it errs high.

import { execFileSync, spawnSync } from 'node:child_process';

const ALLOWED = [
  /^admin\/src\/app\/import\//, // the import and refine screens and their stories
  /^src\/storybook\/import-[\w-]+\.ts$/, // invented fixtures for those stories
];
const FLYTRAP_CAP = 100_000; // characters of diff Flytrap will review
const REVIEW = process.argv.includes('--review');
// The climb fills a PR to 85k; review fixes may then use most of the 15k left under the cap.
const MAX_DIFF_CHARS = REVIEW ? 95_000 : 85_000;

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20 });
const lines = (out) => out.trim().split('\n').filter(Boolean);

git('fetch', '--quiet', 'origin', 'main');
const base = git('merge-base', 'origin/main', 'HEAD').trim();

const tracked = lines(git('diff', '--name-only', '--no-renames', base));
const untracked = lines(git('ls-files', '--others', '--exclude-standard'));

// The committed and uncommitted changes since the base, as Flytrap will see them once pushed.
let chars = git('diff', '--no-renames', base).length;
for (const file of untracked) {
  // `git diff --no-index` exits 1 when the files differ, which for a new file is always.
  const res = spawnSync('git', ['diff', '--no-index', '--', '/dev/null', file], {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  });
  if (res.status !== 0 && res.status !== 1) {
    console.error(`guard: FAIL\n  could not diff ${file}: ${res.stderr.trim()}`);
    process.exit(1);
  }
  chars += res.stdout.length;
}

const files = [...tracked, ...untracked];
const outside = files.filter((file) => !ALLOWED.some((re) => re.test(file)));
const k = (n) => `${(n / 1000).toFixed(1)}k`;

const problems = [];
if (outside.length) problems.push(`outside the fence:\n    ${outside.join('\n    ')}`);
if (chars > MAX_DIFF_CHARS)
  problems.push(
    `diff is ${k(chars)} characters, over the ${k(MAX_DIFF_CHARS)} limit ` +
      `(Flytrap refuses over ${k(FLYTRAP_CAP)})` +
      (REVIEW ? '' : ": the night's PR is full"),
  );

if (problems.length) {
  console.error(`guard: FAIL\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `guard: ok (${files.length} files, ${k(chars)} of ${k(MAX_DIFF_CHARS)} diff characters, ` +
    `${k(MAX_DIFF_CHARS - chars)} left)`,
);
