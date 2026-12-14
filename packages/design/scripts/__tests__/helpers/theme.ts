// Shared fixtures for the theme tests: the theme names, every contrast pair with its minimum, and
// red light's channels and luminance.
import { contrastRatio, MIN_TEXT_CONTRAST, MIN_UI_CONTRAST } from '../../../src/contrast';
import { THEME_CONTRAST_RULES, themes, type ThemeName } from '../../../src/theme';

export const THEME_NAMES = Object.keys(themes) as ThemeName[];

export const MIN = { text: MIN_TEXT_CONTRAST, ui: MIN_UI_CONTRAST } as const;

/** [theme, foreground, background, minimum] for every rule, in both themes. */
export const PAIRS = THEME_NAMES.flatMap((theme) =>
  THEME_CONTRAST_RULES.flatMap((rule) =>
    rule.backgrounds.map((bg) => [theme, rule.foreground, bg, MIN[rule.kind]] as const),
  ),
);

export const red = themes.red;

/** #RRGGBB(AA) → 0 to 255 channels. */
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** WCAG relative luminance: white is 1. */
export const lum = (hex: string) => (contrastRatio(hex, '#000000') - 1) / 20;
