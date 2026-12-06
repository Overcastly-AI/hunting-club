/**
 * The themes the app and the web draw (theme.ts `themes`): self-contained (no imports), so the
 * basemap palettes and @huntclub/shared's style builder name them without the theme's tokens.
 */
export const THEME_NAMES = ['light', 'dark', 'red'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];
