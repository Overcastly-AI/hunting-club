import { UI_FONT_FACES, uiThemes, type UiTextStyleName, type UiTheme } from '@huntclub/design';
import { StyleSheet, type TextStyle } from 'react-native';

import { useTheme } from './ThemeProvider';
import { tabularNums } from './typography';

/**
 * The redesign's theme object for the app's hand-ported shadcn components (app/src/ui):
 * shadcn colour names, effects, corner radius, and the touch type and control sizes, built from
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
    ...(style.tabular ? tabularNums : {}),
  } as const satisfies TextStyle;
}

/** What StyleSheet.create accepts: named view, text and image styles. */
type NamedStyles = Parameters<typeof StyleSheet.create>[0];

/**
 * A component's styles built from the current UiTheme:
 * `const useStyles = makeUiStyles((ui) => ({ … }))` at module level, then
 * `const styles = useStyles()` in the component. Each theme's StyleSheet is built once and
 * shared by every instance (memoised per theme).
 */
export function makeUiStyles<S extends NamedStyles>(
  build: (ui: UiTheme) => S & NamedStyles,
): () => Readonly<S> {
  const cache = new WeakMap<UiTheme, Readonly<S>>();
  return function useStyles() {
    const ui = useUiTheme();
    let styles = cache.get(ui);
    if (!styles) {
      styles = StyleSheet.create(build(ui));
      cache.set(ui, styles);
    }
    return styles;
  };
}
