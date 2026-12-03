// Theme tokens only (CLAUDE.md): no colour literal, no Tailwind palette colour, no arbitrary
// colour and no text under 13 px in a package's sources, and no legal hunting times. One
// list of rules for the kit (packages/ui) and the public site (site/), each checking its own
// sources; the generated theme.css is the only place a colour value is written.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const TOKEN_RULES: readonly [string, RegExp][] = [
  ['colour literal', /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/],
  [
    'Tailwind palette colour',
    /\b(?:bg|text|border|ring|fill|stroke|outline|decoration|from|to|via|divide|shadow)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/,
  ],
  ['arbitrary colour', /\b(?:bg|text|border|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch|color)/],
  ['text under 13 px', /\btext-(?:xs|\[(?:[0-9]|1[0-2])px\])/],
  ['legal hunting hours', /shooting (?:hours|light|time)/i],
];

/** Every .ts, .tsx and .css file under `dir`, but tests and the names in `skip`. */
export function sourceFiles(dir: string, skip: ReadonlySet<string> = new Set()): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (skip.has(name)) return [];
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path, skip);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

/** The files (relative to `dir`) breaking `pattern`. */
export const filesMatching = (dir: string, files: readonly string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((f) => relative(dir, f));
