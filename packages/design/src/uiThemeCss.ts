// The web's theme.css (ui.ts uiThemeCss): every theme's variables, the sizes on desktop, touch and
// phones, and Tailwind's theme mapped onto them.
import { uiContainer } from './containers';
import { kebab, PHONE_MEDIA, rem, SHORT_MEDIA } from './cssTokens';
import { breakpoints } from './sizes';
import { THEME_ATTRIBUTE, themes, type Theme, type ThemeName } from './theme';
import { webFontStack } from './type';
import { SIDEBAR_MEDIA, TOUCH_MEDIA, uiControl, type UiControlName } from './uiControls';
import type { Responsive } from './uiResponsive';
import { uiColors } from './uiThemeObject';
import {
  UI_COLOR_VARIABLES,
  UI_EFFECT_COLORS,
  UI_EFFECT_VARIABLES,
  uiFontWeight,
  uiRadius,
  uiTextScale,
  type UiTextStyle,
  type UiTextStyleName,
} from './uiTokens';
import { uiEffects } from './uiEffects';

const emOf = (em: number) => `${em}em`;

/** CSS variable names of one type style (raw, set per media) and its Tailwind theme key. */
export const uiTextVariable = (name: UiTextStyleName) => ({
  size: `--ui-text-${kebab(name)}`,
  lineHeight: `--ui-text-${kebab(name)}-lh`,
  theme: `--text-${kebab(name)}`,
});

export const uiControlVariable = (name: UiControlName) => ({
  raw: `--ui-${kebab(name)}`,
  theme: `--spacing-${kebab(name)}`,
});

const block = (selector: string, decls: Record<string, string>, indent = '') =>
  [
    `${indent}${selector} {`,
    ...Object.entries(decls).map(([k, v]) => `${indent}  ${k}: ${v};`),
    `${indent}}`,
  ].join('\n');

function themeDeclarations(theme: Theme): Record<string, string> {
  return {
    'color-scheme': theme.colorScheme,
    ...mapKeys(uiColors(theme), (k) => `--${k}`),
    ...mapKeys(uiEffects(theme), (k) => `--${k}`),
  };
}

const mapKeys = (o: Record<string, string>, f: (k: string) => string) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));

function sizeDeclarations(at: keyof Responsive): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const [name, s] of Object.entries(uiTextScale) as [UiTextStyleName, UiTextStyle][]) {
    const v = uiTextVariable(name);
    decls[v.size] = rem(s.size[at]);
    decls[v.lineHeight] = rem(s.lineHeight[at]);
  }
  for (const [name, c] of Object.entries(uiControl) as [UiControlName, Responsive][]) {
    decls[uiControlVariable(name).raw] = `${c[at]}px`;
  }
  return decls;
}

/** The text styles' phone steps (PHONE_MEDIA), e.g. the site's display headline at 30. */
function phoneOverrides(): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const [name, s] of Object.entries(uiTextScale) as [UiTextStyleName, UiTextStyle][]) {
    if (!s.phone) continue;
    const v = uiTextVariable(name);
    decls[v.size] = rem(s.phone.size);
    decls[v.lineHeight] = rem(s.phone.lineHeight);
  }
  return decls;
}

/** Only the sizes that differ on touch, so the touch block stays short. */
function touchOverrides(): Record<string, string> {
  const desktop = sizeDeclarations('desktop');
  return Object.fromEntries(
    Object.entries(sizeDeclarations('touch')).filter(([k, v]) => desktop[k] !== v),
  );
}

function tailwindTheme(): Record<string, string> {
  const t: Record<string, string> = {};
  for (const names of Object.values(UI_COLOR_VARIABLES))
    for (const name of names) t[`--color-${name}`] = `var(--${name})`;
  for (const k of UI_EFFECT_COLORS) {
    const name = UI_EFFECT_VARIABLES[k];
    t[`--color-${name}`] = `var(--${name})`;
  }
  t['--font-sans'] = webFontStack;
  for (const [name, w] of Object.entries(uiFontWeight)) t[`--font-weight-${name}`] = String(w);
  for (const [name, s] of Object.entries(uiTextScale) as [UiTextStyleName, UiTextStyle][]) {
    const v = uiTextVariable(name);
    t[v.theme] = `var(${v.size})`;
    t[`${v.theme}--line-height`] = `var(${v.lineHeight})`;
    t[`${v.theme}--font-weight`] = String(s.weight);
    if (s.tracking) t[`${v.theme}--letter-spacing`] = emOf(s.tracking);
  }
  for (const [name, px] of Object.entries(uiRadius)) {
    if (name === 'base' || name === 'full') continue;
    t[`--radius-${name}`] = `${px}px`;
  }
  for (const [name, width] of Object.entries(uiContainer)) t[`--container-${name}`] = width;
  t['--shadow-xs'] = 'var(--ui-shadow-xs)';
  t['--shadow-md'] = 'var(--ui-shadow-md)';
  t['--shadow-lg'] = 'var(--ui-shadow-lg)';
  t['--shadow-sheet'] = 'var(--ui-shadow-sheet)';
  for (const name of Object.keys(uiControl) as UiControlName[]) {
    const v = uiControlVariable(name);
    t[v.theme] = `var(${v.raw})`;
  }
  t['--breakpoint-sm'] = `${breakpoints.tablet}px`;
  t['--breakpoint-lg'] = `${breakpoints.desktop}px`;
  return t;
}

/** A Tailwind variant for a media query (a list of queries kept whole). */
const customVariant = (name: string, media: string) =>
  `@custom-variant ${name} {\n  @media ${media} {\n    @slot;\n  }\n}`;

/** What `@huntclub/ui/theme.css` says it is (and the test that it is up to date names the script). */
export const UI_THEME_CSS_HEADER =
  '/* Generated from @huntclub/design (theme.ts, ui.ts) by `npm run theme -w @huntclub/ui`. Do not edit. */';

/**
 * The 48 px touch hit area, centred, invisible, never inflating the box, wherever the kit
 * draws its touch sizes (TOUCH_MEDIA: a phone or tablet, or any coarse pointer), so a field,
 * a chip, a row's link or a small button drawn under 48 still takes a 48 x 48 tap (UI
 * review 2026-12-09, second pass: on a coarse pointer only, a phone-width window had none).
 * The control needs `relative` (in its own classes, so tailwind-merge can resolve it).
 */
function hitUtility(): string {
  return `@utility hit {\n  @media ${TOUCH_MEDIA} {\n${block(
    '&::after',
    {
      content: '""',
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: `max(100%, var(${uiControlVariable('hit').raw}))`,
      height: `max(100%, var(${uiControlVariable('hit').raw}))`,
      transform: 'translate(-50%, -50%)',
    },
    '    ',
  )}\n  }\n}`;
}

/**
 * packages/ui/src/theme.css: the themes as shadcn variables (dark on :root, daylight where
 * data-theme="light" is set or the device prefers light with no choice made, the same
 * mechanism as the old stylesheet's themeCss()), the type and control sizes (desktop, then
 * touch under TOUCH_MEDIA), and Tailwind v4's theme mapped onto them. Tailwind's own palette,
 * type sizes, radii, shadows and weights are cleared, so only tokens can be used.
 */
export function uiThemeCss(): string {
  const attr = (name: ThemeName) => `[${THEME_ATTRIBUTE}="${name}"]`;
  const dark = themeDeclarations(themes.dark);
  const light = themeDeclarations(themes.light);
  return [
    UI_THEME_CSS_HEADER,
    block(`:root,\n${attr('dark')}`, { ...dark, '--radius': `${uiRadius.base}px` }),
    `@media (prefers-color-scheme: light) {\n${block(`:root:not(${attr('dark')})`, light, '  ')}\n}`,
    block(attr('light'), light),
    // Never a page's theme on the web: red light's tokens where a map is drawn in it (the ground
    // and an editor's layer under the map style's data-theme: the stands' plates and icons).
    block(attr('red'), themeDeclarations(themes.red)),
    block(':root', sizeDeclarations('desktop')),
    `@media ${TOUCH_MEDIA} {\n${block(':root', touchOverrides(), '  ')}\n}`,
    `@media ${PHONE_MEDIA} {\n${block(':root', phoneOverrides(), '  ')}\n}`,
    block('@theme', {
      '--color-*': 'initial',
      '--font-*': 'initial',
      '--font-weight-*': 'initial',
      '--text-*': 'initial',
      '--radius-*': 'initial',
      '--container-*': 'initial',
      '--shadow-*': 'initial',
      '--breakpoint-*': 'initial',
    }),
    block('@theme inline', tailwindTheme()),
    // The block form: the one-line form keeps only a media list's first query.
    customVariant('touch', TOUCH_MEDIA),
    customVariant('docked', SIDEBAR_MEDIA),
    // A phone on its side: the map's sheet is the side sheet with its short peek.
    customVariant('short', SHORT_MEDIA),
    // A `tapBox`'s drawn part while the box has keyboard focus (ui lib/styles.ts, focusRing's rule).
    '@custom-variant tap-focus (:where(.group\\/tap:focus-visible:not([data-quiet-focus])) &);',
    hitUtility(),
    '',
  ].join('\n');
}
