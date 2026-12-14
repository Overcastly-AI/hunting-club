/**
 * Dark ("field"), light ("daylight") and red light ("night") themes: the one source of every
 * colour in the app, the club admin and the site (docs/design/redesign-spec.md 1.2). Dark is the
 * default; daylight is a clean white on a faint grey-green page, chosen for glare, never cream;
 * red light is deep reds on near-black for the phone before dawn (docs/SPEC.md "Accessibility"),
 * nothing bright and nothing blue, so a hunter's eyes stay used to the dark. Every theme has the
 * same semantic names, so a component written against one works in the others. Every pair the
 * design draws is held to WCAG contrast by THEME_CONTRAST_RULES below
 * (scripts/__tests__/theme.test.ts, and docs/design/contrast-table.md generated from them), in
 * every theme. The web's shadcn variables (`--background`, `--card`, …) are generated from these
 * names one to one (ui.ts, packages/ui/src/theme.css); the web draws dark and daylight only.
 *
 * The chrome is a ladder, deepest to highest: `canvas`, `plate`, `raised` and `pressed`. Orange
 * (`accent`, blaze) has three jobs only: you, the main action and the selected item.
 */
import { blendOver } from './contrast.ts';
import { RED, RED_LIGHT_IMAGERY, RED_LIGHT_NAME } from './redLight.ts';
import type { ThemeName } from './themeNames.ts';

export { RED_LIGHT_IMAGERY } from './redLight.ts';
export type { ThemeName } from './themeNames.ts';

/** Hex colours of one theme. Every theme defines every name. */
export interface ThemeColors {
  /** The page; also the tab bar, the admin rail and text fields (the direction's pit). */
  readonly canvas: string;
  /** Anything floating on the map; sheets, panels, dialogs and tables (the direction's plate). */
  readonly plate: string;
  /** Secondary buttons, table heads, the selected row. */
  readonly raised: string;
  /** A raised control while hovered or pressed. */
  readonly pressed: string;
  /** Hairlines that divide cells and rows (the direction's hair; nothing depends on seeing them). */
  readonly borderSubtle: string;
  /** Outlines of controls (the direction's edge): 3:1 on every surface. */
  readonly borderControl: string;
  /** Words and readouts (the direction's ink). */
  readonly text: string;
  /** Second-line text (the direction's quiet). */
  readonly textSecondary: string;
  /** Disabled labels and placeholders only: still 4.5:1 on every surface. */
  readonly textTertiary: string;
  /** Fill of the main action, the selected item and you (the direction's blaze). */
  readonly accent: string;
  readonly accentHover: string;
  /** Edge of an accent fill. Light: a deeper orange, because orange alone does not pass 3:1 on white. */
  readonly accentBorder: string;
  /** Text and icons on an accent fill: near-black. White on accent is banned (2.6:1). */
  readonly onAccent: string;
  /** Orange as text: only the "You" map label (redesign spec 1.2). */
  readonly accentText: string;
  /** Focus ring, on :focus-visible only (orange as text, so it passes 3:1). */
  readonly focusRing: string;
  readonly success: string;
  readonly successTint: string;
  readonly onSuccess: string;
  /** A position heard just now (the solid freshness ring); "Open"; mesh connected. */
  readonly fresh: string;
  /** A position not heard just now (the broken freshness ring). */
  readonly stale: string;
  /** Ask for a Hand (the direction's lantern) and the warning tone. Never styled like 911. */
  readonly warning: string;
  /** Ask for a Hand's wash and the warning tint (the direction's lantern-wash). */
  readonly warningTint: string;
  /** Destructive actions and errors. */
  readonly danger: string;
  readonly dangerTint: string;
  /** Text on a filled danger button (the confirm step only). */
  readonly onDanger: string;
  /** The unread badge and the north arrow: the only other red. */
  readonly alert: string;
  readonly onAlert: string;
  readonly info: string;
  readonly infoTint: string;
  /** The wind arrow in the conditions readout. */
  readonly wind: string;
  /** The club's property line over the map (the same in both themes). */
  readonly mapLine: string;
  /** The dark casing under the property line (the same in both themes). */
  readonly mapCasing: string;
  /**
   * A tooltip's fill (an icon button's name on hover or keyboard focus). Daylight: the ink,
   * inverted. Field and Red light: their raised fill, never a light slab over a night map (UI
   * Director's review of PR 370, 2026-12-11: Night Scout's stack tooltip was #ECEEEC).
   */
  readonly tooltip: string;
  /** A tooltip's words. */
  readonly onTooltip: string;
  /**
   * The plate a QR code is shown on: light in dark and daylight alike (the field ink, the light
   * qrSvg fills the code's own quiet zone with), since a phone camera reads a QR code dark on
   * light only. Red light: its brightest red, never white.
   */
  readonly qrPlate: string;
}

/**
 * Elevation and the HUD (docs/design/redesign-spec.md 1.4): CSS values, not contrast-checked.
 * Shadows only go under things that float (the HUD, popovers, dialogs, sheets, map markers);
 * cards on a page never get one.
 */
export interface ThemeEffects {
  /** Button outline, Input, the active Tabs trigger. */
  readonly shadowXs: string;
  /** Popover, DropdownMenu, Select content, Tooltip. */
  readonly shadowMd: string;
  /** Dialog, Sheet and every HUD object. */
  readonly shadowLg: string;
  /** The map's bottom sheet, cast up over the map from its top edge (redesign spec 6.5). */
  readonly shadowSheet: string;
  /** Behind a Dialog and a modal Sheet. */
  readonly scrim: string;
  /** The HUD fill: `plate` at HUD_ALPHA over the map (#RRGGBBAA). */
  readonly hud: string;
  /** The HUD's 1 px edge over imagery. */
  readonly hudBorder: string;
}

export interface Theme {
  /** CSS `color-scheme` for native controls and scrollbars. */
  readonly colorScheme: 'dark' | 'light';
  readonly colors: ThemeColors;
  readonly effects: ThemeEffects;
}

/** The HUD (map pill, icon group, layers popover) is `plate` at 92% over the map. */
export const HUD_ALPHA = 0.92;
/**
 * The map backing (a map style's picture's `backing`, colors.ts `stylePictures`) is its halo at
 * 72% over the map: translucent, so the ground still shows through, yet the map's words on it read over any
 * imagery and every basemap (UI Director's review, 2026-12-10: place labels ran under the scale).
 */
export const MAP_BACKING_ALPHA = 0.72;
/** `hex` at `alpha` as #RRGGBBAA (the HUD fill, the map backing). */
export const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0')}`;

/** Hunter orange: the same fill in both themes. */
const BLAZE = '#FF7A1F';
const BLAZE_HOVER = '#FF8F40';
/** Near-black text on orange (7.3:1). */
const ON_BLAZE = '#160E06';
const WHITE = '#FFFFFF';
/**
 * The property line and its casing, the same in both themes: hi-vis yellow-green, the colour of
 * a safety vest and of boundary flagging, over a dark casing (UI Director, 2026-12-06: the white
 * line read as a road on Hybrid). Nothing else on the map is this colour: roads are white and
 * grey, federal public land a deeper gold fill, zones violet, shared marks pink, you orange.
 */
const MAP_LINE = '#CCFF00';
const MAP_CASING = '#0A0C0B';

/** Field (dark) values that more than one token uses. */
const FIELD = {
  canvas: MAP_CASING,
  plate: '#121614',
  raised: '#1A1F1C',
  ink: '#ECEEEC',
  green: '#4ADE80',
  gold: '#F5C04E',
  sky: '#8EC5FF',
  onRed: '#1A0503',
} as const;

/** A QR code's plate in dark and daylight: the field ink, qrSvg's own quiet zone colour. */
const QR_PLATE = FIELD.ink;

/** Field (dark): a loden-tinted charcoal ladder (redesign spec 1.2). The default. */
export const darkTheme = {
  colorScheme: 'dark',
  colors: {
    canvas: FIELD.canvas,
    plate: FIELD.plate,
    raised: FIELD.raised,
    pressed: '#232925',
    borderSubtle: '#252B28',
    borderControl: '#6F7A74',
    text: FIELD.ink,
    textSecondary: '#9CA6A0',
    textTertiary: '#8F9993',
    accent: BLAZE,
    accentHover: BLAZE_HOVER,
    accentBorder: BLAZE,
    onAccent: ON_BLAZE,
    accentText: BLAZE_HOVER,
    focusRing: BLAZE_HOVER,
    success: FIELD.green,
    successTint: '#13251A',
    onSuccess: FIELD.canvas,
    fresh: FIELD.green,
    stale: FIELD.gold,
    warning: FIELD.gold,
    warningTint: '#2A2310',
    // A touch lighter than alert, so it still reads as text on a pressed fill.
    danger: '#F2655A',
    dangerTint: '#331A18',
    onDanger: FIELD.onRed,
    alert: '#FF5A4E',
    onAlert: FIELD.onRed,
    info: FIELD.sky,
    infoTint: '#15212C',
    wind: FIELD.sky,
    mapLine: MAP_LINE,
    mapCasing: MAP_CASING,
    tooltip: FIELD.raised,
    onTooltip: FIELD.ink,
    qrPlate: QR_PLATE,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.4)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.5)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.35)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.28)',
    scrim: 'rgba(0, 0, 0, 0.6)',
    hud: withAlpha(FIELD.plate, HUD_ALPHA),
    hudBorder: 'rgba(255, 255, 255, 0.1)',
  },
} as const satisfies Theme;

/** Daylight values that more than one token uses. */
const DAYLIGHT = {
  blue: '#1B5EA6',
  canvas: '#F6F7F5',
  ink: '#0E1412',
} as const;

/**
 * Daylight (light): clean white on a faint grey-green page, body text at 7:1 or better on every
 * surface. Not cream.
 */
export const lightTheme = {
  colorScheme: 'light',
  colors: {
    canvas: DAYLIGHT.canvas,
    plate: WHITE,
    raised: '#EFF1EE',
    pressed: '#E6E9E5',
    borderSubtle: '#E0E4DF',
    borderControl: '#7A847F',
    text: DAYLIGHT.ink,
    // 7:1 or better on every daylight surface, like body text (DAYLIGHT_BODY_TOKENS).
    textSecondary: '#424D48',
    textTertiary: '#56615B',
    accent: BLAZE,
    accentHover: BLAZE_HOVER,
    // A deeper orange edge (3:1 on white) instead of an ink outline around orange.
    accentBorder: '#C4540C',
    onAccent: ON_BLAZE,
    accentText: '#A8420A',
    focusRing: '#B84D0A',
    // Darker than fresh: success text sits on every surface, fresh text only on a plate.
    success: '#0F6B3A',
    successTint: '#E1F1E6',
    onSuccess: WHITE,
    fresh: '#157F3C',
    stale: '#8A6200',
    warning: '#6B4C00',
    warningTint: '#FBEBC0',
    danger: '#B3261E',
    dangerTint: '#FAE3E0',
    onDanger: WHITE,
    alert: '#C2281C',
    onAlert: WHITE,
    info: DAYLIGHT.blue,
    infoTint: '#E1EBF6',
    wind: DAYLIGHT.blue,
    mapLine: MAP_LINE,
    mapCasing: MAP_CASING,
    tooltip: DAYLIGHT.ink,
    onTooltip: DAYLIGHT.canvas,
    qrPlate: QR_PLATE,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.05)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.04)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.16)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.12)',
    scrim: 'rgba(0, 0, 0, 0.4)',
    hud: withAlpha(WHITE, HUD_ALPHA),
    hudBorder: 'rgba(0, 0, 0, 0.1)',
  },
} as const satisfies Theme;

/**
 * Red light (night): the app before dawn. Surfaces are a near-black ladder warmed with red; every
 * word, edge and mark is a red, the brightest of them about a quarter of white's luminance, so
 * nothing on the screen spoils night vision. Status cannot lean on colour here (it never does: an
 * icon and a word go with it, and the freshness ring is solid or broken). Ask for a Hand keeps
 * its own lantern tone, the warmest red of the set, with its hand and its words; never a siren.
 * The phone app only (Settings → Theme); the web admin is not used in the field.
 */
export const redTheme = {
  colorScheme: 'dark',
  colors: {
    canvas: RED.canvas,
    plate: RED.plate,
    raised: RED.raised,
    pressed: '#210707',
    borderSubtle: RED.ember,
    borderControl: RED.line,
    text: RED.ink,
    textSecondary: RED.quiet,
    textTertiary: '#EE2E1C',
    accent: RED.blaze,
    accentHover: RED.ink,
    accentBorder: RED.blaze,
    onAccent: RED.deep,
    accentText: RED.ink,
    focusRing: RED.ink,
    success: RED.quiet,
    successTint: RED.tint,
    onSuccess: RED.canvas,
    fresh: RED.quiet,
    stale: '#C8301F',
    warning: '#FF6A3D',
    warningTint: '#2A0B06',
    danger: '#FF3F2E',
    dangerTint: '#2E0806',
    onDanger: RED.deep,
    alert: '#FF2A17',
    onAlert: RED.deep,
    info: RED.quiet,
    infoTint: RED.tint,
    wind: '#D82818',
    mapLine: RED.line,
    mapCasing: RED.canvas,
    tooltip: RED.raised,
    onTooltip: RED.ink,
    // Nothing white before dawn: its brightest red, still light behind the code's dark modules.
    qrPlate: RED.ink,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.5)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.6)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.5)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.4)',
    scrim: 'rgba(0, 0, 0, 0.7)',
    hud: withAlpha(RED.plate, HUD_ALPHA),
    hudBorder: 'rgba(255, 51, 34, 0.18)',
  },
} as const satisfies Theme;

export const themes = {
  dark: darkTheme,
  light: lightTheme,
  red: redTheme,
} as const satisfies Record<ThemeName, Theme>;
export type ThemeColorToken = keyof ThemeColors;

/**
 * What the reader picks on the web (the club admin): follow the device, or force dark or light.
 * The web has no red light: it is a desk tool, never used in the field before dawn.
 */
export const THEME_PREFERENCES = ['system', 'dark', 'light'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
/** What the hunter picks in the phone app: the web's choices and red light for the dark. */
export const APP_THEME_PREFERENCES = [...THEME_PREFERENCES, 'red'] as const;
export type AppThemePreference = (typeof APP_THEME_PREFERENCES)[number];
/**
 * The theme with nothing saved, in the app and on the web: System, so the map and the pages
 * follow the device (UI Director's review, 2026-12-06: with the OS light and nothing saved, the
 * admin opened dark).
 */
export const DEFAULT_THEME_PREFERENCE = 'system' satisfies ThemePreference;

/**
 * The theme a preference shows. "System" follows the device's appearance (iOS Appearance,
 * Android's dark theme, the browser's prefers-color-scheme): light when it asks for light, else
 * dark (dark-first, also when the device gives no answer). The app and the web both resolve it
 * here.
 */
export function resolveTheme(
  preference: AppThemePreference,
  deviceScheme: string | null | undefined,
): ThemeName {
  if (preference !== 'system') return preference;
  return deviceScheme === 'light' ? 'light' : 'dark';
}
/** The theme setting's name (the app's Settings and the admin's account menu and More sheet). */
export const THEME_LABEL = 'Theme';
/** Words for each theme choice (the app's Settings → Theme and the admin's theme menu). */
export const THEME_PREFERENCE_LABELS = {
  system: 'System',
  dark: 'Dark',
  light: 'Light',
  red: RED_LIGHT_NAME,
} as const satisfies Record<AppThemePreference, string>;

/** Web: localStorage key holding the reader's ThemePreference. */
export const THEME_STORAGE_KEY = 'hcm-theme';
/** Web: attribute on <html> that forces a theme (absent means "system"). */
export const THEME_ATTRIBUTE = 'data-theme';

/** Every surface text and controls sit on, deepest to highest. */
export const SURFACES = ['canvas', 'plate', 'raised', 'pressed'] as const;

/**
 * Body and second-line text: held to MIN_DAYLIGHT_BODY_CONTRAST (7:1) on every daylight
 * surface, for reading in glare.
 */
export const DAYLIGHT_BODY_TOKENS = [
  'text',
  'textSecondary',
] as const satisfies readonly ThemeColorToken[];

/**
 * Contrast rules for every theme: every pair the map-first direction draws (the pairs its
 * tools/contrast.mjs checks), widened to every surface wherever the token can land on one.
 * Each foreground is checked on each listed background, in both themes.
 */
export interface ContrastRule {
  readonly foreground: ThemeColorToken;
  readonly backgrounds: readonly ThemeColorToken[];
  /** `text`: 4.5:1 (MIN_TEXT_CONTRAST); `ui`: 3:1 for edges and rings (MIN_UI_CONTRAST). */
  readonly kind: 'text' | 'ui';
}

const onEverySurface = (kind: ContrastRule['kind'], foregrounds: readonly ThemeColorToken[]) =>
  foregrounds.map((foreground) => ({ foreground, backgrounds: SURFACES, kind }));

export const THEME_CONTRAST_RULES: readonly ContrastRule[] = [
  ...onEverySurface('text', [
    'text',
    'textSecondary',
    'textTertiary',
    'accentText',
    'success',
    'warning',
    'danger',
    'info',
  ]),
  // Control edges, the focus ring, the accent's edge and every ring, arrow or icon on chrome.
  ...onEverySurface('ui', [
    'borderControl',
    'focusRing',
    'accentBorder',
    'fresh',
    'stale',
    'alert',
    'wind',
  ]),
  // "Open" beside a stand and "heard 2 min ago" are fresh text, on a plate only.
  { foreground: 'fresh', backgrounds: ['plate'], kind: 'text' },
  // The selected segment and the on switch are inverted: plate on ink.
  { foreground: 'plate', backgrounds: ['text'], kind: 'text' },
  { foreground: 'onAccent', backgrounds: ['accent', 'accentHover'], kind: 'text' },
  { foreground: 'onSuccess', backgrounds: ['success'], kind: 'text' },
  { foreground: 'onDanger', backgrounds: ['danger'], kind: 'text' },
  { foreground: 'onAlert', backgrounds: ['alert'], kind: 'text' },
  // Status text on its own tint (badges, banners, Ask for a Hand). Never text on any other tint.
  { foreground: 'success', backgrounds: ['successTint'], kind: 'text' },
  { foreground: 'warning', backgrounds: ['warningTint'], kind: 'text' },
  { foreground: 'danger', backgrounds: ['dangerTint'], kind: 'text' },
  { foreground: 'info', backgrounds: ['infoTint'], kind: 'text' },
  // Ask for a Hand's second line ("Pings club members") is ink on the gold wash.
  { foreground: 'text', backgrounds: ['warningTint'], kind: 'text' },
  // A tooltip's words on its fill.
  { foreground: 'onTooltip', backgrounds: ['tooltip'], kind: 'text' },
];

/** Grey at `level` (0 to 1) as #RRGGBB: white under raster-brightness-max. */
const grey = (level: number) =>
  `#${Math.round(level * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0')
    .repeat(3)}`;

/**
 * The HUD over the worst imagery for its theme: the dark HUD over white ground (snow, a bright
 * field), the daylight HUD over black, and the red HUD over the brightest ground red light lets
 * through (white, greyed and dimmed, under the veil). Text on it is held to 4.5:1
 * (HUD_TEXT_TOKENS).
 */
export const HUD_WORST_GROUND = {
  dark: '#FFFFFF',
  light: '#000000',
  red: blendOver(
    RED_LIGHT_IMAGERY.veil,
    grey(RED_LIGHT_IMAGERY.brightnessMax),
    RED_LIGHT_IMAGERY.veilOpacity,
  ).toUpperCase(),
} as const satisfies Record<ThemeName, string>;
/** Text drawn on the HUD: words and second lines. */
export const HUD_TEXT_TOKENS = [
  'text',
  'textSecondary',
] as const satisfies readonly ThemeColorToken[];
