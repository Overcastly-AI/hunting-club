import { UI_FONT_FACES, uiThemes, type UiTextStyleName, type UiTheme } from '@huntclub/design';
import type { TextStyle } from 'react-native';

import { makeStyles, type NamedStyles } from './makeStyles';
import { useTheme } from './ThemeProvider';

/**
 * The redesign's theme object for the app's hand-ported shadcn components (app/src/ui):
 * shadcn colour names, effects, radii, and the touch type and control sizes, built from
 * @huntclub/design's theme.ts like the web's theme.css. The parity test
 * (__tests__/uiParity.test.ts) holds the two equal.
 */
export { uiThemes };
export type { UiTheme };

/** The UI theme for the current dark or light theme. */
export function useUiTheme(): UiTheme {
  return uiThemes[useTheme().colorScheme];
}

/**
 * One style of the type scale as React Native text: the static Archivo cut for its weight
 * (fontWeight stays 'normal', so neither platform fakes a bold), size, line height, tracking
 * in px and tabular figures. The same on both themes (sizes are the touch column).
 */
export function uiText(name: UiTextStyleName) {
  const style = uiThemes.dark.text[name];
  return {
    fontFamily: UI_FONT_FACES[style.weight],
    fontWeight: 'normal',
    fontSize: style.size,
    lineHeight: style.lineHeight,
    letterSpacing: style.tracking * style.size,
    ...(style.tabular ? { fontVariant: ['tabular-nums'] } : {}),
  } as const satisfies TextStyle;
}

/**
 * makeStyles for the shadcn port: the styles are built from the current UiTheme (memoised per
 * theme, like makeStyles, which this is built on).
 */
export function makeUiStyles<S extends NamedStyles>(build: (ui: UiTheme) => S & NamedStyles) {
  return makeStyles<S>((theme) => build(uiThemes[theme.colorScheme]));
}
