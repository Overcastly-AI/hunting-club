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
import { RED_LIGHT_IMAGERY, RED_LIGHT_NAME } from './redLight.ts';
import type { ThemeName } from './themeNames.ts';
import { darkTheme, lightTheme, redTheme } from './themePalettes.ts';
import type { Theme, ThemeColors } from './themeShape.ts';

export { RED_LIGHT_IMAGERY } from './redLight.ts';
export * from './themeShape.ts';
export * from './themePalettes.ts';
export type { ThemeName } from './themeNames.ts';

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
