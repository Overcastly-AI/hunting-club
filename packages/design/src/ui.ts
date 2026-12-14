// The redesign's shadcn/ui tokens (docs/design/redesign-spec.md 1 to 3), derived from the one
// source in theme.ts: the web's theme.css (packages/ui/src/theme.css, written by uiThemeCss())
// and the app's theme object (uiThemes) are both built from here, and a parity test in the app
// holds the two equal. No React Native or DOM code.
import { uiContainer } from './containers';
import { COMPACT_MEDIA, DESKTOP_MEDIA, kebab, PHONE_MEDIA, rem, SHORT_MEDIA } from './cssTokens';
import { LOGO_ATTR, LOGO_LOCKUP } from './logo';
import { breakpoints, sizes } from './sizes';
import {
  THEME_ATTRIBUTE,
  themes,
  type Theme,
  type ThemeColorToken,
  type ThemeEffects,
  type ThemeName,
} from './theme';
import { textScale, webFontStack } from './type';

/**
 * Each theme token's shadcn variable(s), one to one (redesign spec 1.2). The first name is the
 * token's own; the rest are shadcn's aliases of the same job (the sidebar's, and every
 * `*-foreground` of a neutral surface).
 */
export const UI_COLOR_VARIABLES = {
  canvas: ['background', 'sidebar'],
  text: [
    'foreground',
    'card-foreground',
    'popover-foreground',
    'secondary-foreground',
    'muted-foreground-strong',
    'accent-foreground',
    'sidebar-foreground',
    'sidebar-accent-foreground',
  ],
  plate: ['card', 'popover', 'map-halo'],
  raised: ['muted', 'secondary'],
  pressed: ['accent', 'sidebar-accent'],
  textSecondary: ['muted-foreground'],
  textTertiary: ['placeholder'],
  borderSubtle: ['border', 'sidebar-border'],
  borderControl: ['input'],
  accent: ['primary', 'sidebar-primary'],
  accentHover: ['primary-hover'],
  onAccent: ['primary-foreground', 'sidebar-primary-foreground'],
  accentBorder: ['primary-edge'],
  accentText: ['primary-text'],
  focusRing: ['ring', 'sidebar-ring'],
  danger: ['destructive'],
  dangerTint: ['destructive-tint'],
  onDanger: ['destructive-foreground'],
  success: ['success'],
  successTint: ['success-tint'],
  onSuccess: ['success-foreground'],
  warning: ['warning'],
  warningTint: ['warning-tint'],
  info: ['info'],
  infoTint: ['info-tint'],
  fresh: ['fresh'],
  stale: ['stale'],
  alert: ['alert'],
  onAlert: ['alert-foreground'],
  wind: ['wind'],
  mapLine: ['map-line'],
  mapCasing: ['map-casing'],
  tooltip: ['tooltip'],
  onTooltip: ['tooltip-foreground'],
  qrPlate: ['qr-plate'],
} as const satisfies Record<ThemeColorToken, readonly [string, ...string[]]>;

/** Each effect's CSS variable (`--ui-` because Tailwind owns `--shadow-*` in @theme). */
export const UI_EFFECT_VARIABLES = {
  shadowXs: 'ui-shadow-xs',
  shadowMd: 'ui-shadow-md',
  shadowLg: 'ui-shadow-lg',
  shadowSheet: 'ui-shadow-sheet',
  scrim: 'scrim',
  hud: 'hud',
  hudBorder: 'hud-border',
} as const satisfies Record<keyof ThemeEffects, string>;

/**
 * The effects that are colours (a fill or an edge, not a shadow): the HUD's fill and edge and the
 * scrim. They are colours too, by their variable name: Tailwind's `bg-hud` on the web and
 * `ui.colors.hud` in the app (the app read `ui.colors.hud` while only `ui.effects.hud` existed,
 * so the map HUD drew with no fill on either platform).
 */
export const UI_EFFECT_COLORS = [
  'hud',
  'hudBorder',
  'scrim',
] as const satisfies readonly (keyof ThemeEffects)[];

/** Every colour name the app's `ui.colors` has: each token's shadcn variables and the effect colours. */
export type UiColorName =
  | (typeof UI_COLOR_VARIABLES)[ThemeColorToken][number]
  | (typeof UI_EFFECT_VARIABLES)[(typeof UI_EFFECT_COLORS)[number]];
/**
 * A theme token's own shadcn name (its first variable), e.g. `textSecondary` is `muted-foreground`:
 * for a token the shared specs name (`mapChrome.legend.head`'s), read from the app's `ui.colors`.
 */
export const uiColorName = <T extends ThemeColorToken>(
  token: T,
): (typeof UI_COLOR_VARIABLES)[T][0] => UI_COLOR_VARIABLES[token][0];

/** Every effect name the app's `ui.effects` has. */
export type UiEffectName = (typeof UI_EFFECT_VARIABLES)[keyof ThemeEffects];

/** Every edge is 1 px (redesign spec 1.4); 2 px only for the rings below. */
export const UI_BORDER_WIDTH = 1;
/** The focus ring: 2 px of `--ring`, 2 px outside the box (`:focus-visible` on the web). */
export const UI_RING = { width: 2, offset: 2 } as const;

/** Corner radii in px (redesign spec 1.4). `base` is shadcn's `--radius` (`rounded-lg`). */
export const uiRadius = {
  base: 8,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  /** A drawn phone's frame on the site (its screen inside is this less the frame's padding). */
  device: 48,
  /** A drawn wall screen's frame (the clubhouse board) on a phone; 8 more from the tablet width. */
  board: 28,
  full: 999,
} as const;
export type UiRadius = Exclude<keyof typeof uiRadius, 'base'>;

/** Archivo at normal width only (never the `wdth` axis), three weights (redesign spec 2). */
export const uiFontWeight = { normal: 400, medium: 500, semibold: 600 } as const;
export const UI_FONT_STRETCH = '100%';
export type UiFontWeight = (typeof uiFontWeight)[keyof typeof uiFontWeight];

/**
 * The app's static Archivo cuts, one font family per weight (React Native cannot pick a weight
 * from one family reliably on both platforms). Each is app/assets/fonts/<name>.ttf, made from
 * the variable file at normal width (app/assets/fonts/README.md).
 */
export const UI_FONT_FACES = {
  400: 'Archivo-Regular',
  500: 'Archivo-Medium',
  600: 'Archivo-SemiBold',
} as const satisfies Record<UiFontWeight, string>;

/** A size in px on desktop (>= 1024 with a fine pointer) and on touch (the app; phones, tablets). */
export interface Responsive {
  readonly desktop: number;
  readonly touch: number;
}
const both = (px: number): Responsive => ({ desktop: px, touch: px });

/** One style of the type scale: px sizes, weight, tracking in em, tabular figures. */
export interface UiTextStyle {
  readonly size: Responsive;
  readonly lineHeight: Responsive;
  readonly weight: UiFontWeight;
  /** Letter spacing in em (0 for none). */
  readonly tracking: number;
  /** Tabular figures: anything measured (a time, a distance, a count, a price). */
  readonly tabular?: true;
  /** A smaller step on a phone held either way (PHONE_MEDIA), over the touch size. */
  readonly phone?: { readonly size: number; readonly lineHeight: number };
}

const style = (
  size: number | Responsive,
  lineHeight: number | Responsive,
  weight: UiTextStyle['weight'],
  tracking = 0,
  tabular?: true,
): UiTextStyle => ({
  size: typeof size === 'number' ? both(size) : size,
  lineHeight: typeof lineHeight === 'number' ? both(lineHeight) : lineHeight,
  weight,
  tracking,
  ...(tabular ? { tabular } : {}),
});
const { normal, medium, semibold } = uiFontWeight;
const r = (desktop: number, touch: number): Responsive => ({ desktop, touch });

/**
 * The type scale (redesign spec 2): Tailwind's `text-<name>` on the web (kebab case), the same
 * names in the app (touch sizes). No text under 13 px anywhere; body 16.
 */
export const uiTextScale = {
  /** The site hero headline. */
  display: {
    ...style(r(56, 36), r(60, 40), semibold, -0.03),
    // About 30 on a phone (UAT 12-02, kept since): the legacy scale's phone step, one source.
    phone: textScale.display.phone,
  },
  /** A site section heading (the spec's h2). */
  headline: style(r(32, 26), r(38, 32), semibold, -0.02),
  pageTitle: style(r(24, 20), r(32, 28), semibold, -0.02),
  sheetTitle: style(17, 24, semibold, -0.01),
  /** A card, section or plan title. */
  title: style(16, 24, semibold, -0.01),
  /**
   * The wordmark beside the logo (sign-in, the site and admin headers): its size and line. The
   * lockup sets the wordmark's own weight and width (LOGO_LOCKUP, Design's brand spec).
   */
  brand: style(20, 24, semibold, -0.01),
  /** A readout cell's value. */
  stat: style(20, 28, semibold, -0.01, true),
  /** A typed code (the sign-in code field): the readout's size, its digits spaced apart. */
  code: style(20, 28, semibold, 0.3, true),
  /** A plan's price figure on the site (redesign spec 6.7; add `tabular-nums`). */
  price: style(36, 40, semibold, -0.02, true),
  body: style(16, 24, normal),
  /** The site's lead paragraph (muted). */
  lede: style(r(18, 16), r(28, 24), normal),
  /** Labels, buttons and nav items. */
  label: style(r(14, 16), 20, medium),
  /** Text typed into an input (16 on touch: iOS zooms into anything smaller). */
  field: style(16, 24, normal),
  tableHead: style(13, 18, medium),
  /** A section header in a panel or sheet (muted). */
  sectionHead: style(13, 18, medium),
  /** Captions and second lines (muted). */
  small: style(13, 18, normal),
  badge: style(13, 16, medium),
  tabLabel: style(13, 16, medium),
  mapLabel: style(13, 16, semibold),
  mapDetail: style(13, 16, normal),
  zoneLabel: style(13, 16, medium, 0.06),
  initials: style(13, 16, semibold),
  /** The map pill (tabular). */
  pill: style(r(13, 14), 18, medium, 0, true),
} as const satisfies Record<string, UiTextStyle>;
export type UiTextStyleName = keyof typeof uiTextScale;

/** The smallest text anywhere, on or off the map. */
export const UI_MIN_TEXT = 13;

/**
 * Drawn control sizes in px (redesign spec 3). The drawn box follows density; the hit area is
 * `sizes.minTapTarget` (48) on any touch input, added invisibly (the `hit` utility on the web,
 * `hitSlop` in the app), never by inflating the box.
 */
export const uiControl = {
  /** Button `sm`, `default`, `lg`. */
  controlSm: r(32, 36),
  control: r(36, 40),
  controlLg: r(40, 44),
  /** Button `icon` and `icon-sm` (square). */
  controlIcon: r(36, 40),
  controlIconSm: r(32, 36),
  /** Input and Select trigger. */
  field: r(36, 44),
  /** Tabs track and trigger. */
  tabs: r(36, 40),
  tabsTrigger: r(30, 34),
  badge: both(22),
  /** A Badge's icon. */
  badgeIcon: both(14),
  count: both(20),
  tableHead: both(36),
  /** A table row; stacked rows on touch. */
  tableRow: r(44, 48),
  /** A list row in a panel. */
  listRow: r(40, 48),
  sidebarItem: both(36),
  /** The sidebar, open and collapsed to its icon rail. */
  sidebar: both(240),
  sidebarRail: both(48),
  /** A one-column settings page's width at most (Club settings), in the page's gutters. */
  settingsColumn: both(640),
  /** The phone tab bar (above the safe area). */
  tabBar: both(56),
  /** Switch track and knob. */
  switchWidth: r(32, 40),
  switchHeight: r(18, 24),
  switchKnob: r(12, 18),
  /** Checkbox and radio. */
  check: r(16, 20),
  /** Avatar `default` and `sm` (round for a person, square for a club). */
  avatar: both(32),
  avatarSm: both(28),
  /** The map pill. */
  pill: r(36, 40),
  /**
   * A basemap's thumbnail in Layers (3 to a row in the 360 px popover and on a 375 px phone;
   * web/scripts/basemap-thumbs.ts draws them at 3x). Larger than the 72 x 48 first cut, so the
   * styles read apart at a glance (UI Director, 2026-12-06).
   */
  basemapThumbWidth: both(96),
  basemapThumbHeight: both(64),
  /** Lucide icons inside controls. */
  icon: r(16, 20),
  /** The touch hit area (owner rule). */
  hit: both(sizes.minTapTarget),
} as const satisfies Record<string, Responsive>;
export type UiControlName = keyof typeof uiControl;

/**
 * The web kit's controls drawn at least the touch hit area (`hit`, 48) on touch: every Button
 * size, a Tabs trigger, and an Input or Select, so a phone's Add stand, row Actions, Show more, a
 * tab or a field is a 48 px box you can see, not a 36 or 44 px one with an invisible margin (UI
 * review 2026-12-09; fields in its third round). Fixed here once, for the web kit's Button, Tabs,
 * Input and NativeSelect; the app's own controls keep their sizes and `hitSlop`.
 */
export const WEB_TOUCH_FLOOR_CONTROLS = [
  'controlSm',
  'control',
  'controlLg',
  'controlIcon',
  'controlIconSm',
  'tabsTrigger',
  'field',
] as const satisfies readonly UiControlName[];

/** A web kit control's drawn size in px at `at`: its `uiControl` size, floored at `hit` on touch. */
export function webControlSize(name: UiControlName, at: keyof Responsive): number {
  const size = uiControl[name][at];
  const floored = (WEB_TOUCH_FLOOR_CONTROLS as readonly UiControlName[]).includes(name);
  return at === 'touch' && floored ? Math.max(size, uiControl.hit.touch) : size;
}

/** The Checkbox tick's stroke (heavier than the icons' so it reads at 12 to 16 px). */
export const UI_CHECK_STROKE = 2.5;

/** Desktop sizes apply at >= 1024 with a fine pointer; anything else is touch (redesign spec 3). */
export const TOUCH_MEDIA = `(max-width: ${breakpoints.desktop - 1}px), (pointer: coarse)`;
/**
 * A primary pointer that hovers (a mouse or trackpad): the only one whose hover opens a tooltip.
 * A phone matches neither part, so WebKit's hover left behind by a tap opens nothing.
 */
export const HOVER_POINTER_MEDIA = '(hover: hover) and (pointer: fine)';

/**
 * The admin shell's two layouts (redesign spec 6.1, 6.2): the bottom tab bar on a phone held
 * either way (narrower than the tablet width, or a short window: a phone on its side), and the
 * sidebar everywhere else (collapsed to its icon rail by default below the desktop width).
 * SIDEBAR_MEDIA is exactly the rest; on the web it is the `docked:` variant.
 */
export const TAB_BAR_MEDIA = `${COMPACT_MEDIA}, ${SHORT_MEDIA}`;
export const SIDEBAR_MEDIA = `${DESKTOP_MEDIA}, (min-width: ${breakpoints.tablet}px) and (min-height: ${breakpoints.shortHeight}px)`;

/** Cascade layers, lowest first: Tailwind's theme and preflight, the web's base, then the kit. */
export const CSS_LAYERS = ['theme', 'base', 'components', 'utilities'] as const;
export const CSS_LAYER_ORDER = `@layer ${CSS_LAYERS.join(', ')};`;

/** A stylesheet wrapped in one cascade layer, after the layer order (so file order never matters). */
export const layerCss = (layer: (typeof CSS_LAYERS)[number], css: string) =>
  `${CSS_LAYER_ORDER}\n@layer ${layer} {\n${css}\n}\n`;

/** One theme as the app reads it: shadcn names, effects, radii, and the touch type and control sizes. */
export interface UiTheme {
  /** Which theme this is (the map's picture follows it: `mapPictures[ui.name]`). */
  readonly name: ThemeName;
  readonly colorScheme: Theme['colorScheme'];
  /**
   * By shadcn variable name: `background`, `card`, `primary-foreground`, … and the effect
   * colours (`hud`, `hud-border`, `scrim`). Typed by name, so a missing colour fails typecheck.
   */
  readonly colors: Readonly<Record<UiColorName, string>>;
  readonly effects: Readonly<Record<UiEffectName, string>>;
  readonly radius: typeof uiRadius;
  readonly text: {
    readonly [K in UiTextStyleName]: Omit<UiTextStyle, 'size' | 'lineHeight'> & {
      readonly size: number;
      readonly lineHeight: number;
    };
  };
  readonly control: { readonly [K in UiControlName]: number };
  /**
   * What `text` is scaled by: 1 for the theme as built, the Text size setting's factor for one
   * made by `scaleUiText` (the app scales its stylesheets' type by it too).
   */
  readonly textScale: number;
}

/** A theme's colours by shadcn variable name (the theme tokens only, not the effect colours). */
export function uiColors(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [token, names] of Object.entries(UI_COLOR_VARIABLES) as [
    ThemeColorToken,
    readonly string[],
  ][]) {
    for (const name of names) out[name] = theme.colors[token];
  }
  return out;
}

function uiEffects(theme: Theme): Record<string, string> {
  return Object.fromEntries(
    (Object.entries(UI_EFFECT_VARIABLES) as [keyof ThemeEffects, string][]).map(([k, name]) => [
      name,
      theme.effects[k],
    ]),
  );
}

const mapValues = <T, U>(o: Record<string, T>, f: (v: T) => U) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

/** The effect colours by variable name (`hud`, `hud-border`, `scrim`). */
const uiEffectColors = (theme: Theme) =>
  Object.fromEntries(UI_EFFECT_COLORS.map((k) => [UI_EFFECT_VARIABLES[k], theme.effects[k]]));

function uiTheme(name: ThemeName): UiTheme {
  const theme: Theme = themes[name];
  return {
    name,
    colorScheme: theme.colorScheme,
    colors: { ...uiColors(theme), ...uiEffectColors(theme) } as UiTheme['colors'],
    effects: uiEffects(theme) as UiTheme['effects'],
    radius: uiRadius,
    text: mapValues(uiTextScale, (s: UiTextStyle) => ({
      ...s,
      size: s.size.touch,
      lineHeight: s.lineHeight.touch,
    })) as UiTheme['text'],
    control: mapValues(uiControl, (c: Responsive) => c.touch) as UiTheme['control'],
    textScale: 1,
  };
}

/** The app's theme objects (touch sizes), one per theme; the parity test compares them with theme.css. */
export const uiThemes = {
  dark: uiTheme('dark'),
  light: uiTheme('light'),
  red: uiTheme('red'),
} as const satisfies Record<ThemeName, UiTheme>;

/**
 * `ui` with its type scaled by `factor` (the app's Text size setting, `textScaleFor`): every
 * size and line height, tracking staying in em. Colours, radii and control sizes are the same;
 * rows grow with their text because they set a min height, never a height. `ui` itself at 1.
 */
export function scaleUiText(ui: UiTheme, factor: number): UiTheme {
  if (factor === ui.textScale) return ui;
  const by = factor / ui.textScale;
  return {
    ...ui,
    text: mapValues(ui.text, (s: UiTheme['text'][UiTextStyleName]) => ({
      ...s,
      size: s.size * by,
      lineHeight: s.lineHeight * by,
    })) as UiTheme['text'],
    textScale: factor,
  };
}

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
    hitUtility(),
    '',
  ].join('\n');
}

/** A search field's clear icon, in px: the kit's small icon (a field's leading Search is 16). */
const SEARCH_CLEAR_ICON = 16;
/**
 * Its shape: Lucide's X (the kit's icons), as a mask, so it fills with the theme's colour. A mask
 * reads only the shape's alpha: `currentColor` in an image is opaque, whatever its hue.
 */
const SEARCH_CLEAR_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M18 6 6 18M6 6l12 12'/></svg>",
)}") center / contain no-repeat`;

/**
 * A search field's clear (x), once there is text: the theme's second-line ink, drawn through
 * the X icon's shape, never the browser's own (white in a dark scheme: Red light's Search
 * for a place drew #FFFFFF, UI Director's review of PR 370, 2026-12-11).
 */
function searchClearCss(): string[] {
  return [
    "  input[type='search']::-webkit-search-cancel-button {",
    '    -webkit-appearance: none;',
    '    appearance: none;',
    `    width: ${rem(SEARCH_CLEAR_ICON)};`,
    `    height: ${rem(SEARCH_CLEAR_ICON)};`,
    '    cursor: pointer;',
    '    background-color: var(--muted-foreground);',
    `    -webkit-mask: ${SEARCH_CLEAR_MASK};`,
    `    mask: ${SEARCH_CLEAR_MASK};`,
    '  }',
  ];
}

/**
 * packages/ui/src/styles.css, the entry a web surface imports: the layer order first (so the
 * web's `base` layer sits between preflight and the utilities), Tailwind with no
 * automatic source scanning (each surface adds its own @source), tw-animate-css, the theme,
 * and the base rules. Under reduced motion every primitive is instant.
 */
export function uiStylesCss(): string {
  return [
    UI_THEME_CSS_HEADER,
    CSS_LAYER_ORDER,
    "@import 'tailwindcss' source(none);",
    "@import 'tw-animate-css';",
    "@import './theme.css';",
    "@source '.';",
    '',
    '@layer base {',
    '  * {',
    '    @apply border-border outline-ring;',
    '  }',
    '  html {',
    `    font-stretch: ${UI_FONT_STRETCH};`,
    '    -webkit-text-size-adjust: 100%;',
    '    text-size-adjust: 100%;',
    '  }',
    '  body {',
    '    @apply bg-background text-foreground font-sans text-body;',
    '  }',
    '  /* A modal <dialog> is open: the page behind does not scroll. */',
    '  html:has(:modal) {',
    '    overflow: hidden;',
    '  }',
    '  ::placeholder {',
    '    color: var(--placeholder);',
    '  }',
    ...searchClearCss(),
    '  @media (prefers-reduced-motion: reduce) {',
    '    [data-slot],',
    '    [data-slot]::before,',
    '    [data-slot]::after {',
    '      animation-duration: 0s !important;',
    '      transition-duration: 0s !important;',
    '    }',
    '  }',
    '}',
    '',
    ...logoLockupCss(),
    '',
  ].join('\n');
}

/**
 * The header lockup (logo.ts LOGO_LOCKUP): the bare mark at 1.4x the wordmark's cap height, 0.35x
 * its own height from the word, and the word in live Archivo 800 at 82% width, at the brand size.
 */
function logoLockupCss(): string[] {
  const lockup = `[${LOGO_ATTR}='lockup']`;
  const mark = `[${LOGO_ATTR}='mark']`;
  return [
    '@layer components {',
    `  ${lockup} {`,
    '    display: inline-flex;',
    '    align-items: center;',
    `    gap: ${LOGO_LOCKUP.gap};`,
    '    font-size: var(--text-brand);',
    '    line-height: var(--text-brand--line-height);',
    '    letter-spacing: var(--text-brand--letter-spacing);',
    `    font-weight: ${LOGO_LOCKUP.weight};`,
    `    font-stretch: ${LOGO_LOCKUP.stretch};`,
    '    color: var(--foreground);',
    '  }',
    `  ${mark} {`,
    '    display: inline-flex;',
    '    flex-shrink: 0;',
    `    height: ${LOGO_LOCKUP.markHeight};`,
    '  }',
    `  ${mark} > svg {`,
    '    height: 100%;',
    '    width: auto;',
    '  }',
    '}',
  ];
}
