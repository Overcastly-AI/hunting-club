// The web's and the app's ui tokens (ui.ts): the shadcn colour and effect variables of each theme
// token, radii, font weights and faces, and the type scale.
import type { ThemeColorToken, ThemeEffects } from './theme';
import { UI_BRAND_WEIGHT } from './logo';
import { textScale } from './type';
import { both, r, type Responsive } from './uiResponsive';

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
 * A text style's weight: one of the three for words, or the wordmark's (UI_BRAND_WEIGHT, the
 * `brand` style only).
 */
export type UiTextWeight = UiFontWeight | typeof UI_BRAND_WEIGHT;

/**
 * The app's static Archivo cuts, one font family per weight (React Native cannot pick a weight
 * from one family reliably on both platforms). Each is app/assets/fonts/<name>.ttf, made from
 * the variable file at normal width (app/assets/fonts/README.md).
 */
export const UI_FONT_FACES = {
  400: 'Archivo-Regular',
  500: 'Archivo-Medium',
  600: 'Archivo-SemiBold',
  [UI_BRAND_WEIGHT]: 'Archivo-ExtraBold',
} as const satisfies Record<UiTextWeight, string>;

/** One style of the type scale: px sizes, weight, tracking in em, tabular figures. */
export interface UiTextStyle {
  readonly size: Responsive;
  readonly lineHeight: Responsive;
  readonly weight: UiTextWeight;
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
   * The wordmark beside the logo (sign-in, the site and admin headers): its size, line and the
   * brand weight. The web's lockup also sets its width (LOGO_LOCKUP, Design's brand spec).
   */
  brand: style(20, 24, UI_BRAND_WEIGHT, -0.01),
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
