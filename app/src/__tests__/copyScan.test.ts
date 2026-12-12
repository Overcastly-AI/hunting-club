// Members never see channels, keys, presets or regions (CLAUDE.md; docs/SPEC.md "Channels and
// onboarding"): only Advanced radio settings names them. This reads every word the app's copy
// files show (their string and template literals, never comments or property names), every
// word written straight into a screen (JSX text), and the shared copy (`packages/shared`) the app
// shows too, such as the Privacy and Terms text, and holds them to that.
import { readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import ts from 'typescript';

import { SRC, sourceFiles } from '../test-utils/sourceFiles';

/** The radio words a member never sees, singular or plural, in any case. */
const RADIO_WORDS = /\b(channel|key|preset|region)s?\b/i;

/** The one copy file allowed to name them: Advanced radio settings. */
const ADVANCED = join(SRC, 'settings', 'advancedRadioCopy.ts');

/** The app's copy files: `copy.ts` in each feature, and `…Copy.ts`. */
const COPY_FILES = sourceFiles(SRC, /(^|[a-z])[cC]opy\.ts$/);
const SCREEN_FILES = sourceFiles(SRC, /\.tsx$/);

/** `packages/shared`: copy the app shows next to the web (legal text, club and map words). */
const SHARED_SRC = join(SRC, '..', '..', 'packages', 'shared', 'src');
const SHARED_FILES = sourceFiles(SHARED_SRC, /\.tsx?$/);

/**
 * Shared words that may name a radio word, by file and the top-level declaration that holds them,
 * each with why no member sees them as a radio word.
 */
const SHARED_ALLOWED: Readonly<Record<string, string>> = {
  'locationPrivacy.ts: RESET_CLUB_KEY':
    'Reset club key is for admins only (web My club, the app Club tab for admins; SPEC)',
  'locationPrivacy.ts: ZONE_ONLY_RESET_PROMPT':
    'asked of an admin only, right after they switch the club to Zone only',
  'clubSettings.ts: CLUB_SETTINGS':
    "the club's radio region in Club settings (web, admins) and Edit club (the app, admins only)",
  'clubSettings.ts: CLUB_DETAILS_PROBLEMS':
    'what to fix in the radio region field of Club settings and Edit club, admins only',
  'memberActions.ts: MEMBER_ACTIONS':
    'Remove from club, for admins only (web Roster, the app Members screen for admins), names Reset club key',
  'draw.ts: shapeHandleLabel': 'the keyboard’s arrow keys, in the admin shape editor',
  'api.ts: channelKeyBase64Schema': 'a validation message for a bad payload, never shown',
  'fields.ts: channelKeySchema': 'a validation message for bad stored data, never shown',
  'entitlementSigner.ts: signerFor': 'Node only (the club API), never in the app',
  'tileRegions.ts: regionsNamed': 'a build script error, never in the app',
};

/** A shown string and the top-level declaration it sits in (`?` when none). */
type Shown = { words: string; owner: string };

/** The name of the top-level statement `node` sits in. */
function ownerOf(node: ts.Node): string {
  let top = node;
  while (top.parent && !ts.isSourceFile(top.parent)) top = top.parent;
  if (ts.isVariableStatement(top))
    return top.declarationList.declarations[0]?.name.getText() ?? '?';
  const named = top as ts.Node & { name?: ts.Node };
  return named.name ? named.name.getText() : '?';
}

/** Every word a file shows: its literals (copy files) or its JSX text (screens). */
function wordsOf(file: string, kind: 'copy' | 'screen'): Shown[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const words: Shown[] = [];
  const visit = (node: ts.Node): void => {
    if (kind === 'screen' && ts.isJsxText(node)) {
      if (node.text.trim()) words.push({ words: node.text.trim(), owner: ownerOf(node) });
    } else if (
      kind === 'copy' &&
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      !ts.isImportDeclaration(node.parent) &&
      !ts.isExportDeclaration(node.parent) &&
      !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
    ) {
      words.push({ words: node.text, owner: ownerOf(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return words;
}

/** Each shown string that names a radio word, with its file and declaration. */
const radioWordsIn = (files: readonly string[], kind: 'copy' | 'screen') =>
  files.flatMap((file) =>
    wordsOf(file, kind)
      .filter(({ words }) => RADIO_WORDS.test(words))
      .map((shown) => ({ file, ...shown })),
  );

/** "file: words" for each shown string that names a radio word. */
const offenders = (files: readonly string[], kind: 'copy' | 'screen') =>
  radioWordsIn(files, kind).map(({ file, words }) => `${relative(SRC, file)}: ${words}`);

/**
 * The shared strings that name a radio word, keyed "file: declaration", less code tags: a single
 * lowercase word (`kind: 'region'`) is a value the code compares, never words on a screen.
 */
const sharedRadioWords = () =>
  radioWordsIn(SHARED_FILES, 'copy')
    .filter(({ words }) => !/^[a-z]+$/.test(words))
    .map(({ file, owner, words }) => ({ at: `${basename(file)}: ${owner}`, words }));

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

  it('never names them in the shared copy the app shows, outside the admin-only allowlist', () => {
    expect(SHARED_FILES).toContain(join(SHARED_SRC, 'legal.ts'));
    expect(
      sharedRadioWords()
        .filter(({ at }) => !(at in SHARED_ALLOWED))
        .map(({ at, words }) => `${at}: ${words}`),
    ).toEqual([]);
  });

  it('keeps the shared allowlist to words that are still there (Reset club key among them)', () => {
    const found = new Set(sharedRadioWords().map(({ at }) => at));
    expect(Object.keys(SHARED_ALLOWED).filter((at) => !found.has(at))).toEqual([]);
    expect(sharedRadioWords()).toContainEqual({
      at: 'locationPrivacy.ts: RESET_CLUB_KEY',
      words: 'Reset club key',
    });
  });
});
