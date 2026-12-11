// CSS for the web surfaces (club admin and public site), generated from the tokens so no
// page retypes a value. Plain strings: no DOM code here.
import { BASEMAP_STYLE_IDS, basemapPalettes } from './basemaps';
import { colors, mapPlanColors, stylePictures, type MapPicture } from './colors';
import { mapChrome, sheetPeek } from './mapChrome';
import { breakpoints, motion, radii, SHORT_WINDOW, sizes, spacing } from './sizes';
import {
  THEME_ATTRIBUTE,
  DEFAULT_THEME_PREFERENCE,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
  themes,
  type Theme,
  type ThemeEffects,
  type ThemeColorToken,
} from './theme';
import {
  fontAxisLimits,
  fontFallback,
  fontFamily,
  fontWidth,
  textScale,
  webFontStack,
  type TextScaleEntry,
  type TextStyleName,
} from './type';

/** Browser default root size: type is set in rem so it follows the reader's text-size setting. */
export const ROOT_FONT_PX = 16;
export const rem = (px: number) => `${px / ROOT_FONT_PX}rem`;

/** `surfaceRaised` → `surface-raised`, `surface0` → `surface-0`, `title1` → `title-1`. */
export const kebab = (name: string) => name.replace(/[A-Z]|\d+/g, (c) => `-${c.toLowerCase()}`);

/** Desktop width and wider (the admin's two-pane layouts). */
export const DESKTOP_MEDIA = `(min-width: ${breakpoints.desktop}px)`;

/** Below this width the compact type sizes apply (phones). */
export const COMPACT_MEDIA = `(max-width: ${breakpoints.tablet - 1}px)`;

/** The reader asked for less motion: animations land at once (the map's 3D tilt too). */
export const REDUCED_MOTION_MEDIA = '(prefers-reduced-motion: reduce)';

/** Under desktop width and shorter than a tablet: a phone on its side (`SHORT_WINDOW`). */
export const SHORT_MEDIA = `(max-width: ${SHORT_WINDOW.maxWidth}px) and (max-height: ${SHORT_WINDOW.maxHeight}px)`;

/** A phone held either way: narrower than `breakpoints.phone`, or on its side (SHORT_MEDIA). */
export const PHONE_MEDIA = `(max-width: ${breakpoints.phone - 1}px), ${SHORT_MEDIA}`;

/**
 * The iPhone's notch, rounded corners and home indicator, for CSS: what each edge of a web page
 * keeps clear once the viewport is viewport-fit=cover (VIEWPORT_META, @huntclub/shared); 0 on
 * screens without them. The club admin and the public site both pad with these.
 */
export const SAFE_AREA = {
  top: 'env(safe-area-inset-top, 0px)',
  right: 'env(safe-area-inset-right, 0px)',
  bottom: 'env(safe-area-inset-bottom, 0px)',
  left: 'env(safe-area-inset-left, 0px)',
} as const;

/** CSS custom properties for every design token, e.g. `--color-surface-raised`. */
export function tokenVariables(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries({ ...colors, ...mapPlanColors })) {
    vars[`--color-${kebab(name)}`] = value;
  }
  for (const [name, value] of Object.entries(spacing)) vars[`--space-${name}`] = `${value}px`;
  for (const [name, value] of Object.entries(radii)) vars[`--radius-${kebab(name)}`] = `${value}px`;
  vars['--control-border'] = `${sizes.controlBorder}px`;
  vars['--selected-border'] = `${sizes.selectedBorder}px`;
  vars['--motion-fast'] = `${motion.fast}ms`;
  vars['--motion-base'] = `${motion.base}ms`;
  vars['--motion-easing'] = motion.easing;
  Object.assign(vars, mapChromeVariables());
  return vars;
}

/** The map chrome spec as `--map-chrome-*` variables (px and ms), e.g. `--map-chrome-pill-height`. */
export function mapChromeVariables(): Record<string, string> {
  const {
    inset,
    pill,
    stack,
    iconGroup,
    drawTool,
    drawBar,
    sheet,
    footer,
    legend,
    autoHide,
    labels,
  } = mapChrome;
  const px = (n: number) => `${n}px`;
  return {
    '--map-chrome-inset': px(inset),
    '--map-chrome-pill-height': px(pill.height),
    '--map-chrome-pill-max-width': px(pill.maxWidth),
    '--map-chrome-pill-width': px(pill.width),
    '--map-chrome-pill-card-width': px(pill.cardWidth),
    '--map-chrome-stack-button': px(stack.button),
    '--map-chrome-stack-gap': px(stack.gap),
    '--map-chrome-zoom-width': px(stack.zoomWidth),
    '--map-chrome-zoom-height': px(stack.zoomHeight),
    '--map-chrome-icon-cell': px(iconGroup.cell),
    '--map-chrome-sheet-handle': px(sheet.handleZone),
    '--map-chrome-grabber-width': px(sizes.grabberWidth),
    '--map-chrome-grabber-height': px(sizes.grabberHeight),
    '--map-chrome-grabber-top': px(sheet.grabber.top),
    '--map-chrome-sheet-peek': px(sheetPeek('web')),
    '--map-chrome-sheet-peek-editor': px(sheetPeek('webEditor')),
    '--map-chrome-draw-tool-width': px(drawTool.width),
    '--map-chrome-draw-tool-height': px(drawTool.height),
    '--map-chrome-draw-bar-pad': px(drawBar.pad),
    '--map-chrome-draw-bar-count': px(drawBar.count),
    '--map-chrome-sheet-half': `${sheet.detents.half * 100}%`,
    '--map-chrome-sheet-full': `${sheet.detents.full * 100}%`,
    '--map-chrome-sheet-side-width': px(sheet.side.width),
    // The tallest any phone sheet gets (dialogs, menus), as a share of the window.
    '--map-chrome-sheet-max': `${sheet.detents.full * 100}dvh`,
    '--map-chrome-footer-height': px(footer.height),
    '--map-chrome-legend-width': px(legend.width),
    '--map-chrome-legend-list-height': px(legend.listHeight),
    '--map-chrome-legend-swatch': px(legend.swatch),
    '--map-chrome-legend-strip': px(legend.strip),
    '--map-chrome-legend-line': px(legend.line),
    '--map-chrome-legend-dismiss': px(legend.dismiss),
    '--map-chrome-legend-head-pad': px(legend.head.pad),
    // Above the footer line: its clearance and its height, then the gap.
    '--map-chrome-legend-bottom': px(footer.clearance + footer.height + legend.gap),
    '--map-chrome-fade': `${autoHide.fadeMs}ms`,
    '--map-chrome-label-max-width': px(labels.maxWidth),
    '--map-chrome-label-max-height': px(labels.maxHeight),
    '--map-chrome-label-size': px(labels.text.size),
    '--map-chrome-label-weight': String(labels.text.weight),
    '--map-chrome-label-halo': px(labels.text.halo),
    '--map-chrome-label-color': themeVar(labels.text.color),
    '--map-chrome-label-halo-color': themeVar(labels.text.haloColor),
  };
}

/** On a map's box: the style it draws (`BasemapStyleId`), so its ground shows in that style's colour. */
export const MAP_STYLE_ATTRIBUTE = 'data-map-style';

/**
 * A map style's picture (colors.ts `stylePictures`) as CSS variables under MAP_STYLE_ATTRIBUTE:
 * the words, their halo and the translucent backing the footer line (the scale bar, its length
 * and the credit) draws in, so the web's footer follows the map's style, never the page's theme,
 * as the app's does (UI Director's review of #367, 2026-12-11).
 */
export const MAP_STYLE_PICTURE_VARIABLES = {
  text: '--map-style-text',
  halo: '--map-style-halo',
  backing: '--map-style-backing',
} as const satisfies Partial<Record<keyof MapPicture, string>>;

/** A style's ground and picture as declarations. */
const styleDeclarations = (ground: string, picture: MapPicture) =>
  [
    `--map-style-ground: ${ground};`,
    ...Object.entries(MAP_STYLE_PICTURE_VARIABLES).map(
      ([key, name]) => `${name}: ${picture[key as keyof typeof MAP_STYLE_PICTURE_VARIABLES]};`,
    ),
  ].join(' ');

/**
 * Each map style's own ground (`basemapPalettes[...].ground`) as `--map-style-ground` and its
 * picture (MAP_STYLE_PICTURE_VARIABLES) under MAP_STYLE_ATTRIBUTE; where no style is named, the
 * plan's ground (the aerial's base tone) and Hybrid's picture. A map's box and its loading
 * placeholder fill with the style's background until its tiles arrive, so a cold load never
 * flashes another colour first (UI review 2026-12-09: the olive fill flashed before Topo).
 */
export function mapStyleCss(): string {
  return [
    `:root { ${styleDeclarations(mapPlanColors.mapGround, stylePictures.hybrid)} }`,
    ...BASEMAP_STYLE_IDS.map(
      (id) =>
        `[${MAP_STYLE_ATTRIBUTE}="${id}"] { ${styleDeclarations(basemapPalettes[id].ground, stylePictures[id])} }`,
    ),
  ].join('\n');
}

const declarations = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');

/** `:root { … }` declaring every token variable; motion is instant under reduced motion. */
export function rootVariablesCss(): string {
  return [
    `:root { ${declarations(tokenVariables())} color-scheme: dark; }`,
    `@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 0ms; --motion-base: 0ms; --map-chrome-fade: 0ms; } }`,
    // A phone on its side: the shorter peek (mapChrome.sheet.peekBySurface), and the side
    // sheet's full, the map's whole height (mapChrome.sheet.side).
    `@media ${SHORT_MEDIA} { :root { --map-chrome-sheet-peek: ${sheetPeek('web', true)}px; --map-chrome-sheet-half: ${mapChrome.sheet.side.half * 100}%; --map-chrome-sheet-full: ${mapChrome.sheet.side.full * 100}%; } }`,
  ].join('\n');
}

/**
 * CSS custom properties for one theme: `--theme-plate`, `--theme-text`,
 * `--theme-shadow-lg`, `--theme-scrim`, … and `--theme-color-scheme` (`dark` or `light`),
 * which a page applies with `color-scheme: var(--theme-color-scheme)` when it adopts the theme.
 */
/**
 * The CSS variable of one theme colour or effect: `themeVar('successTint')` →
 * `var(--theme-success-tint)`. Typed, so a renamed token fails the build where it is used.
 */
export const themeVar = (token: ThemeColorToken | keyof ThemeEffects) =>
  `var(--theme-${kebab(token)})`;

export function themeVariables(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries({ ...theme.colors, ...theme.effects })) {
    vars[`--theme-${kebab(name)}`] = value;
  }
  vars['--theme-color-scheme'] = theme.colorScheme;
  return vars;
}

/**
 * The themes as CSS: dark on :root (and any `[data-theme="dark"]` subtree), light where
 * `[data-theme="light"]` is set, and light for "system" when the device prefers it (no
 * data-theme attribute). The attribute is set before first paint by themeBootstrapJs().
 */
export function themeCss(): string {
  const attr = (name: string) => `[${THEME_ATTRIBUTE}="${name}"]`;
  const dark = declarations(themeVariables(themes.dark));
  const light = declarations(themeVariables(themes.light));
  return [
    `:root, ${attr('dark')} { ${dark} }`,
    `@media (prefers-color-scheme: light) { :root:not(${attr('dark')}) { ${light} } }`,
    `${attr('light')} { ${light} }`,
  ].join('\n');
}

/**
 * The theme bootstrap: a tiny classic script, loaded from its own file in <head> before the
 * stylesheet (no inline script: the CSP is strict). It reads the reader's choice from
 * localStorage and sets data-theme on <html> before first paint. No choice, an unknown value or
 * blocked storage take DEFAULT_THEME_PREFERENCE (System); "system" leaves the attribute off,
 * so the device setting applies.
 */
export function themeBootstrapJs(): string {
  const json = JSON.stringify;
  return (
    `(function(){var t=${json(DEFAULT_THEME_PREFERENCE)};` +
    `try{var s=localStorage.getItem(${json(THEME_STORAGE_KEY)});if(${json(THEME_PREFERENCES)}.indexOf(s)>=0)t=s}catch(e){}` +
    `if(${json(THEME_PREFERENCES.filter((p) => p in themes))}.indexOf(t)>=0)document.documentElement.setAttribute(${json(THEME_ATTRIBUTE)},t)})();\n`
  );
}

/** CSS declarations for one named text style of the shared type scale. */
export function textStyleCss(entry: TextScaleEntry): string {
  const width = entry.width ?? fontWidth.normal;
  return [
    `font-family: ${webFontStack}`,
    `font-weight: ${entry.weight}`,
    `font-stretch: ${width}%`,
    `font-size: ${rem(entry.size)}`,
    entry.lineHeight === undefined ? '' : `line-height: ${rem(entry.lineHeight)}`,
    entry.tabularNums ? 'font-variant-numeric: tabular-nums' : '',
  ]
    .filter(Boolean)
    .join('; ');
}

/** A smaller step of a text style under `media`, or '' when the style has none. */
function stepCss(
  media: string,
  selector: string,
  step: TextScaleEntry['compact'] | TextScaleEntry['phone'],
): string {
  if (!step) return '';
  return `@media ${media} { ${selector} { font-size: ${rem(step.size)}; line-height: ${rem(step.lineHeight)}; } }`;
}

/**
 * One text style as rules for `selector`: the style, then its compact step (below the tablet
 * width) and its phone step (PHONE_MEDIA), in that order so the smallest that applies wins.
 */
export function textRulesCss(selector: string, entry: TextScaleEntry): string {
  return [
    `${selector} { ${textStyleCss(entry)}; }`,
    stepCss(COMPACT_MEDIA, selector, entry.compact),
    stepCss(PHONE_MEDIA, selector, entry.phone),
  ]
    .filter(Boolean)
    .join('\n');
}

/** Utility classes `.text-body`, `.text-title-1`, … one per text style, with phone sizes. */
export function textClasses(): string {
  return (Object.entries(textScale) as [TextStyleName, TextScaleEntry][])
    .map(([name, entry]) => textRulesCss(`.text-${kebab(name)}`, entry))
    .join('\n');
}

/**
 * The base every web page starts from (the club admin and the public site): the Archivo face at
 * `fontUrl`, the token and theme variables, border-box sizing, native controls in the theme,
 * text the browser never inflates (iOS Safari enlarges text in landscape without it), and the
 * page in the canvas tone with the theme's text colour.
 */
export function baseCss(fontUrl: string): string {
  return [
    fontFaceCss(fontUrl),
    fontFallbackCss(),
    rootVariablesCss(),
    themeCss(),
    mapStyleCss(),
    '* { box-sizing: border-box; }',
    'html { color-scheme: var(--theme-color-scheme); -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }',
    `html, body { margin: 0; background: ${themeVar('canvas')}; color: ${themeVar('text')}; }`,
  ].join('\n');
}

/** The Archivo @font-face for the WOFF2 at `url` (fonts/Archivo-Latin.woff2, fingerprinted). */
export function fontFaceCss(url: string): string {
  return `@font-face {
  font-family: '${fontFamily}';
  src: url('${url}') format('woff2');
  font-weight: ${fontAxisLimits.weight.min} ${fontAxisLimits.weight.max};
  font-stretch: ${fontAxisLimits.width.min}% ${fontAxisLimits.width.max}%;
  font-display: swap;
}`;
}

/** Archivo's stand-in faces (fontFallback): local fonts, so nothing to fetch. */
export function fontFallbackCss(): string {
  const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
  return fontFallback.faces
    .map(
      (face) => `@font-face {
  font-family: '${fontFallback.family}';
  src: ${face.local.map((name) => `local('${name}')`).join(', ')};
  font-weight: ${face.weight.join(' ')};
  size-adjust: ${pct(face.sizeAdjust)};
  ascent-override: ${pct(fontFallback.ascent / face.sizeAdjust)};
  descent-override: ${pct(fontFallback.descent / face.sizeAdjust)};
  line-gap-override: 0%;
}`,
    )
    .join('\n');
}

/** Matches the fingerprinted font file name, for the preload link. */
export const FONT_FILE_PATTERN = /Archivo-Latin-[\w-]+\.woff2$/;
