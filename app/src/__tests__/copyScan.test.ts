// Members never see channels, keys, presets or regions (CLAUDE.md; docs/SPEC.md "Channels and
// onboarding"): only Advanced radio settings names them. This reads every word the app's copy
// files show (their string and template literals, never comments or property names) and every
// word written straight into a screen (JSX text), and holds them to that.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import ts from 'typescript';

import { SRC, sourceFiles } from '../test-utils/sourceFiles';

/** The radio words a member never sees, singular or plural, in any case. */
const RADIO_WORDS = /\b(channel|key|preset|region)s?\b/i;

/** The one copy file allowed to name them: Advanced radio settings. */
const ADVANCED = join(SRC, 'settings', 'advancedRadioCopy.ts');

/** The app's copy files: `copy.ts` in each feature, and `…Copy.ts`. */
const COPY_FILES = sourceFiles(SRC, /(^|[a-z])[cC]opy\.ts$/);
const SCREEN_FILES = sourceFiles(SRC, /\.tsx$/);

/** Every word a file shows: its literals (copy files) or its JSX text (screens). */
function wordsOf(file: string, kind: 'copy' | 'screen'): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const words: string[] = [];
  const visit = (node: ts.Node): void => {
    if (kind === 'screen' && ts.isJsxText(node)) {
      if (node.text.trim()) words.push(node.text.trim());
    } else if (
      kind === 'copy' &&
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      !ts.isImportDeclaration(node.parent) &&
      !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
    ) {
      words.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return words;
}

/** "file: words" for each shown string that names a radio word. */
const offenders = (files: readonly string[], kind: 'copy' | 'screen') =>
  files.flatMap((file) =>
    wordsOf(file, kind)
      .filter((words) => RADIO_WORDS.test(words))
      .map((words) => `${relative(SRC, file)}: ${words}`),
  );

describe('radio words in the app’s copy', () => {
  it('reads every copy file, Advanced radio settings among them', () => {
    expect(COPY_FILES.length).toBeGreaterThanOrEqual(8);
    expect(COPY_FILES).toContain(ADVANCED);
    expect(COPY_FILES).toContain(join(SRC, 'radio', 'copy.ts'));
  });

  it('never names channels, keys, presets or regions outside Advanced radio settings', () => {
    expect(
      offenders(
        COPY_FILES.filter((file) => file !== ADVANCED),
        'copy',
      ),
    ).toEqual([]);
  });

  it('never names them in words written straight into a screen', () => {
    expect(offenders(SCREEN_FILES, 'screen')).toEqual([]);
  });

  it('does name them on Advanced radio settings (the check sees what it looks for)', () => {
    const found = offenders([ADVANCED], 'copy');
    for (const word of ['Region', 'Modem preset', 'Channels'])
      expect(found).toContain(`settings/advancedRadioCopy.ts: ${word}`);
    // And skips what no one sees: comments and property names (`channels:`, "never a key").
    expect(found.join('\n')).not.toMatch(/never a key|^channels$/m);
  });
});
