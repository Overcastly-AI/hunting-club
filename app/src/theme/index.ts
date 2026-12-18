import {
  basemapSwatch,
  boundary,
  colors,
  fontAxisLimits,
  fontSize,
  opacity,
  sizes,
  spacing,
} from '@huntclub/design';

import { fontSources } from './fonts';
import {
  ThemeOverride,
  ThemeProvider,
  useTextScale,
  useTextSizePreference,
  useTheme,
  useThemeName,
  useThemePreference,
} from './ThemeProvider';
import { statusBarStyleOf } from './statusBar';
import { mapMarkHalo, mapTextHalo, mapTextScale, maxFontScale, tabularNums } from './typography';
import {
  makeUiStyles,
  mapPictureOf,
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
  makeUiStyles,
  mapMarkHalo,
  mapPictureOf,
  mapTextHalo,
  mapTextScale,
  maxFontScale,
  opacity,
  sizes,
  spacing,
  statusBarStyleOf,
  tabularNums,
  ThemeOverride,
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
export type { UiTheme };
export type { AppThemePreference, TextSizePreference, ThemeName } from '@huntclub/design';
export {
  APP_THEME_PREFERENCES,
  ICON_SIZE,
  TEXT_SIZE_LABEL,
  TEXT_SIZE_PREFERENCES,
  textSizeChoiceLabel,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
} from '@huntclub/design';
