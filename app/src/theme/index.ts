import {
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontFamily,
  fontSize,
  fontWeight,
  fontWidth,
  opacity,
  radii,
  sizes,
  spacing,
} from '@huntclub/design';

import { fontSources } from './fonts';
import { makeStyles } from './makeStyles';
import { ThemeProvider, resolveThemeName, useTheme, useThemePreference } from './ThemeProvider';
import {
  archivo,
  mapTextHalo,
  mapTextScale,
  maxFontScale,
  tabularNums,
  textStyles,
} from './typography';
import { makeUiStyles, uiText, uiThemes, useUiTheme, type UiTheme } from './ui';

export {
  archivo,
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontFamily,
  fontSize,
  fontSources,
  fontWeight,
  fontWidth,
  makeStyles,
  makeUiStyles,
  mapTextHalo,
  mapTextScale,
  maxFontScale,
  opacity,
  radii,
  sizes,
  spacing,
  resolveThemeName,
  tabularNums,
  textStyles,
  ThemeProvider,
  useTheme,
  useThemePreference,
  uiText,
  uiThemes,
  useUiTheme,
};
export type { UiTheme };
export type {
  ColorToken,
  FontWeight,
  FontWidth,
  Theme,
  ThemeColorToken,
  ThemePreference,
} from '@huntclub/design';
export {
  ICON_SIZE,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
} from '@huntclub/design';

/**
 * Static tokens. `colors` and `boundary` here are the map's own colours (markers,
 * labels and their halo, the property line): they stay the same in both themes.
 * Everything else takes its colours from useTheme() or makeStyles().
 */
export const theme = {
  colors,
  boundary,
  fontFamily,
  fontWeight,
  fontWidth,
  fontSize,
  textStyles,
  mapTextHalo,
  sizes,
  opacity,
  radii,
  spacing,
} as const;
