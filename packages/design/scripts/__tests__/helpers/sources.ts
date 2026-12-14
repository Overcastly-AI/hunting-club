// The repo's own sources for the tests that read them: every .ts, .tsx and .css file under a
// directory (tests left out), and every match of a pattern in them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository root, from this file (packages/design/scripts/__tests__/helpers). */
export const REPO_ROOT = join(__dirname, '../../../../..');

/** Every .ts, .tsx and .css file under `dir`, leaving out `__tests__`. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });
}

/** Each match of `pattern` (a global RegExp) in the sources under `dirs` (repo-relative), as `/file: match`. */
export const matchesInSources = (dirs: readonly string[], pattern: RegExp) =>
  dirs.flatMap((dir) =>
    sourceFiles(join(REPO_ROOT, dir)).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map(
        (m) => `${file.slice(REPO_ROOT.length)}: ${m[0]}`,
      ),
    ),
  );
