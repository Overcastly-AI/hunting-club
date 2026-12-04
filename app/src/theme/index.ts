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
  sizes,
  spacing,
} from '@huntclub/design';

import { fontSources } from './fonts';
import { ThemeProvider, resolveThemeName, useTheme, useThemePreference } from './ThemeProvider';
import { mapTextHalo, mapTextScale, maxFontScale, tabularNums } from './typography';
import { makeUiStyles, uiText, uiThemes, useUiTheme, type UiTheme } from './ui';

export {
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontFamily,
  fontSize,
  fontSources,
  fontWeight,
  fontWidth,
  makeUiStyles,
  mapTextHalo,
  mapTextScale,
  maxFontScale,
  opacity,
  sizes,
  spacing,
  resolveThemeName,
  tabularNums,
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
