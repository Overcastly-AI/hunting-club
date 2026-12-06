import {
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontSize,
  fontWeight,
  fontWidth,
  opacity,
  sizes,
  spacing,
} from '@huntclub/design';

import { fontSources } from './fonts';
import {
  ThemeProvider,
  resolveThemeName,
  useTextScale,
  useTextSizePreference,
  useTheme,
  useThemeName,
  useThemePreference,
  type TextScale,
} from './ThemeProvider';
import { mapMarkHalo, mapTextHalo, mapTextScale, maxFontScale, tabularNums } from './typography';
import {
  makeUiStyles,
  mapPictureOf,
  scaleTypeStyles,
  uiText,
  uiThemes,
  useMapPicture,
  useUiTheme,
  type UiTheme,
} from './ui';

export {
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontSize,
  fontSources,
  fontWeight,
  fontWidth,
  makeUiStyles,
  mapMarkHalo,
  mapPictureOf,
  mapTextHalo,
  mapTextScale,
  maxFontScale,
  opacity,
  sizes,
  spacing,
  resolveThemeName,
  scaleTypeStyles,
  tabularNums,
  ThemeProvider,
  useMapPicture,
  useTextScale,
  useTextSizePreference,
  useTheme,
  useThemeName,
  useThemePreference,
  uiText,
  uiThemes,
  useUiTheme,
};
export type { TextScale, UiTheme };
export type {
  AppThemePreference,
  ColorToken,
  FontWeight,
  FontWidth,
  MapPicture,
  TextSizePreference,
  Theme,
  ThemeColorToken,
  ThemeName,
} from '@huntclub/design';
export {
  APP_THEME_PREFERENCES,
  ICON_SIZE,
  TEXT_SIZE_LABEL,
  TEXT_SIZE_PREFERENCES,
  textSizeChoiceLabel,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
} from '@huntclub/design';
