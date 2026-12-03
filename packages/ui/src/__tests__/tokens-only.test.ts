// Theme tokens only (CLAUDE.md): no colour literal, no Tailwind palette colour, no arbitrary
// colour and no text under 13 px anywhere in the kit's source. theme.css (generated from
// @huntclub/design) is the only place a colour value is written.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(__dirname, '..');
const GENERATED = new Set(['theme.css', 'styles.css']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.(tsx?|css)$/.test(name) && !GENERATED.has(name) ? [path] : [];
  });
}

const RULES: readonly [string, RegExp][] = [
  ['colour literal', /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/],
  [
    'Tailwind palette colour',
    /\b(?:bg|text|border|ring|fill|stroke|outline|decoration|from|to|via|divide|shadow)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/,
  ],
  ['arbitrary colour', /\b(?:bg|text|border|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch|color)/],
  ['text under 13 px', /\btext-(?:xs|\[(?:[0-9]|1[0-2])px\])/],
  ['legal shooting hours', /shooting (?:hours|light|time)/i],
];

describe('the kit uses theme tokens only', () => {
  const sources = files(SRC);

  it('finds the sources', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it.each(RULES)('no %s', (_name, pattern) => {
    const offenders = sources
      .filter((file) => pattern.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
