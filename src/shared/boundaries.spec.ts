import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * ADR 0008: code in `src/shared/` is used by both apps, so it never imports from either
 * one. Without this, a shared file could pull a household page into the public site's
 * bundle, or the other way round.
 */
const SHARED = resolve('src/shared');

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
});
