import {
  mapPictures,
  UI_FONT_FACES,
  uiThemes,
  type MapPicture,
  type UiTextStyleName,
  type UiTheme,
} from '@huntclub/design';
import { StyleSheet, type TextStyle } from 'react-native';

import { useUiTheme } from './ThemeProvider';
import { tabularNums } from './typography';

/**
 * The redesign's theme object for the app's hand-ported shadcn components (app/src/ui):
 * shadcn colour names, effects, corner radius, and the touch type and control sizes, built from
 * @huntclub/design's theme.ts like the web's theme.css. The parity test
 * (__tests__/uiParity.test.ts) holds the two equal.
 */
export { uiThemes, useUiTheme };
export type { UiTheme };

/**
 * The map's own picture in a theme: red light draws it in reds (@huntclub/design). Inside
 * makeUiStyles, `mapPictureOf(ui)`; in a component, `useMapPicture()`.
 */
export const mapPictureOf = (ui: UiTheme): MapPicture => mapPictures[ui.name];

export function useMapPicture(): MapPicture {
  return mapPictureOf(useUiTheme());
}

/**
 * One style of the type scale as React Native text: the static Archivo cut for its weight
 * (fontWeight stays 'normal', so neither platform fakes a bold), size, line height, tracking
 * in px and tabular figures. The same in every theme (sizes are the touch column), at 100%:
 * inside makeUiStyles it follows the hunter's Text size.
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

/** The type keys a Text size factor scales (letter spacing is in px, from the size). */
const TYPE_KEYS = ['fontSize', 'lineHeight', 'letterSpacing'] as const;

/**
 * `styles` with every font size, line height and letter spacing times `factor` (the hunter's
 * Text size, `UiTheme.textScale`); the styles themselves at 1.
 */
export function scaleTypeStyles<S extends NamedStyles>(styles: S, factor: number): S {
  if (factor === 1) return styles;
  const out: Record<string, unknown> = {};
  for (const [name, style] of Object.entries(styles)) {
    const scaled: Record<string, unknown> = { ...(style as object) };
    for (const key of TYPE_KEYS)
      if (typeof scaled[key] === 'number') scaled[key] = (scaled[key] as number) * factor;
    out[name] = scaled;
  }
  return out as S;
}

/**
 * A component's styles built from the current UiTheme:
 * `const useStyles = makeUiStyles((ui) => ({ … }))` at module level, then
 * `const styles = useStyles()` in the component. Each theme's StyleSheet is built once and
 * shared by every instance (memoised per theme and Text size). The type in it (uiText) follows
 * the hunter's Text size: every size, line height and letter spacing is scaled by
 * `ui.textScale`, while `ui.text` is already scaled for anything sized from it (a link's height).
 */
export function makeUiStyles<S extends NamedStyles>(
  build: (ui: UiTheme) => S & NamedStyles,
): () => Readonly<S> {
  const cache = new WeakMap<UiTheme, Readonly<S>>();
  return function useStyles() {
    const ui = useUiTheme();
    let styles = cache.get(ui);
    if (!styles) {
      styles = StyleSheet.create(scaleTypeStyles(build(ui), ui.textScale));
      cache.set(ui, styles);
    }
    return styles;
  };
}
