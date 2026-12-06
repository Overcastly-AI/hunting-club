/**
 * The design docs generated from theme.ts (the one source of every value):
 * docs/design/contrast-table.md (every contrast rule, computed) and the mockups' tokens.css.
 * `npm run docs -w @huntclub/design` rewrites them; scripts/__tests__/designDocs.test.ts fails
 * while either is out of date.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  blendOver,
  contrastRatio,
  MIN_DAYLIGHT_BODY_CONTRAST,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
} from '../src/contrast';
import {
  DAYLIGHT_BODY_TOKENS,
  HUD_ALPHA,
  HUD_TEXT_TOKENS,
  HUD_WORST_GROUND,
  SURFACES,
  THEME_CONTRAST_RULES,
  themes,
  type ThemeColorToken,
  type ThemeName,
} from '../src/theme';
import { UI_COLOR_VARIABLES, uiColors } from '../src/ui';

/** docs/design, from this package's directory (npm runs scripts there). */
export const DESIGN_DOCS_DIR = join(process.cwd(), '..', '..', 'docs', 'design');

const NAMES: Record<ThemeName, string> = {
  dark: 'Field (dark)',
  light: 'Daylight (light)',
  red: 'Red light (night)',
};
const THEME_NAMES = Object.keys(NAMES) as ThemeName[];

export interface ContrastRow {
  foreground: string;
  background: string;
  rule: 'text' | 'ui' | 'body7';
  ratio: number;
  floor: number;
}

/** Every pair checked in one theme: the rules, the daylight 7:1 body rule, the HUD over imagery. */
export function contrastRows(name: ThemeName): ContrastRow[] {
  const c = themes[name].colors;
  const rows: ContrastRow[] = THEME_CONTRAST_RULES.flatMap((rule) =>
    rule.backgrounds.map((bg) => ({
      foreground: rule.foreground,
      background: bg,
      rule: rule.kind,
      ratio: contrastRatio(c[rule.foreground], c[bg]),
      floor: rule.kind === 'text' ? MIN_TEXT_CONTRAST : MIN_UI_CONTRAST,
    })),
  );
  if (name === 'light')
    for (const fg of DAYLIGHT_BODY_TOKENS)
      for (const bg of SURFACES)
        rows.push({
          foreground: fg,
          background: bg,
          rule: 'body7',
          ratio: contrastRatio(c[fg], c[bg]),
          floor: MIN_DAYLIGHT_BODY_CONTRAST,
        });
  const ground = HUD_WORST_GROUND[name];
  const hud = blendOver(c.plate, ground, HUD_ALPHA);
  for (const fg of HUD_TEXT_TOKENS)
    rows.push({
      foreground: fg,
      background: `HUD ${Math.round(HUD_ALPHA * 100)}% over ${ground}`,
      rule: 'text',
      ratio: contrastRatio(c[fg], hud),
      floor: MIN_TEXT_CONTRAST,
    });
  return rows;
}

export function contrastTableMarkdown(): string {
  const out = [
    '<!-- Generated from packages/design/src/theme.ts by `npm run docs -w @huntclub/design`. Do not edit. -->',
    '',
    `| theme.ts | shadcn variable | ${THEME_NAMES.map((n) => NAMES[n]).join(' | ')} |`,
    `|---|---|${THEME_NAMES.map(() => '---|').join('')}`,
    ...Object.entries(UI_COLOR_VARIABLES).map(
      ([token, vars]) =>
        `| \`${token}\` | ${vars.map((v) => `\`--${v}\``).join(', ')} | ${THEME_NAMES.map((n) => `\`${themes[n].colors[token as ThemeColorToken]}\``).join(' | ')} |`,
    ),
  ];
  for (const name of THEME_NAMES) {
    const rows = contrastRows(name);
    const below = rows.filter((r) => r.ratio < r.floor).length;
    out.push(
      '',
      `**${NAMES[name]}: ${rows.length} pairs checked, ${below} below the floor.**`,
      '',
      '| Foreground | On | Rule | Ratio | Floor |',
      '|---|---|---|---|---|',
      ...rows.map(
        (r) =>
          `| \`${r.foreground}\` | \`${r.background}\` | ${r.rule} | ${r.ratio.toFixed(2)} | ${r.floor}${r.ratio < r.floor ? ' FAIL' : ''} |`,
      ),
    );
  }
  return `${out.join('\n')}\n`;
}

/** The mockups' stylesheet variables (`.light` toggles daylight in the static mockups). */
export function mockupTokensCss(): string {
  const block = (name: ThemeName) => {
    const t = themes[name];
    const vars: Record<string, string> = {
      ...Object.fromEntries(Object.entries(uiColors(t)).map(([k, v]) => [`--${k}`, v])),
      '--hud': t.effects.hud,
      '--hud-border': t.effects.hudBorder,
      '--shadow-xs': t.effects.shadowXs,
      '--shadow-md': t.effects.shadowMd,
      '--shadow-lg': t.effects.shadowLg,
      '--scrim': t.effects.scrim,
    };
    return [
      `  color-scheme: ${t.colorScheme};`,
      ...Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`),
    ].join('\n');
  };
  return [
    '/* Generated from packages/design/src/theme.ts by `npm run docs -w @huntclub/design`. Do not edit. */',
    `:root, .dark {\n${block('dark')}\n}`,
    `.light {\n${block('light')}\n}`,
    '',
  ].join('\n');
}

export const DESIGN_DOCS = [
  { file: 'contrast-table.md', content: contrastTableMarkdown },
  { file: join('mockups', 'tokens.css'), content: mockupTokensCss },
] as const;

if (require.main === module) {
  for (const { file, content } of DESIGN_DOCS) {
    writeFileSync(join(DESIGN_DOCS_DIR, file), content());
    console.log(`wrote docs/design/${file}`);
  }
}
