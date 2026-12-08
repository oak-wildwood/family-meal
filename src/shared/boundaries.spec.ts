import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * ADR 0008: code in `src/shared/` is used by both apps, so it never imports from either
 * one, and neither app imports the other. Without this, a household page could end up in the
 * public site's bundle, or the other way round.
 */
const SHARED = resolve('src/shared');
const SITE = [resolve('src/app'), resolve('src/server')];
const ADMIN = resolve('admin/src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') && !name.endsWith('.stories.ts')
      ? [path]
      : [];
  });
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

/** Relative imports in `dirs` that land under `banned`, as "file -> target". */
function crossings(dirs: string[], banned: string): string[] {
  return dirs.flatMap((dir) =>
    sourceFiles(dir).flatMap((file) =>
      importsOf(file)
        .filter((spec) => spec.startsWith('.'))
        .map((spec) => resolve(file, '..', spec))
        .filter((target) => target.startsWith(banned + '/'))
        .map((target) => `${relative('.', file)} -> ${relative('.', target)}`),
    ),
  );
}

describe('shared code boundaries', () => {
  it('finds the shared files', () => {
    expect(sourceFiles(SHARED).length).toBeGreaterThan(10);
  });

  it('imports nothing from either app', () => {
    const offenders = sourceFiles(SHARED).flatMap((file) =>
      importsOf(file)
        .filter((spec) => spec.startsWith('.'))
        .map((spec) => resolve(file, '..', spec))
        .filter((target) => !target.startsWith(SHARED + '/'))
        .map((target) => `${relative('.', file)} -> ${relative('.', target)}`),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps the site from importing the household app', () => {
    expect(crossings(SITE, ADMIN)).toEqual([]);
  });

  it('keeps the household app from importing the site', () => {
    expect(crossings([ADMIN], resolve('src/app'))).toEqual([]);
    expect(crossings([ADMIN], resolve('src/server'))).toEqual([]);
  });
});
