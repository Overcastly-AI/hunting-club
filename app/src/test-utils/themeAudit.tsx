import {
  basemapSwatch,
  imageryColor,
  mapPictures,
  publicLand,
  uiThemes,
  type AppThemePreference,
  type TextSizePreference,
  type Theme,
  type ThemeName,
} from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { saveTextSize, saveThemePreference } from '../db/appState';
import { migrate } from '../db/migrate';
import { migrations } from '../db/migrations';
import { ThemeProvider } from '../theme';
import { createTestDatabase } from './nodeSqlite';

/**
 * Wraps a screen in the real ThemeProvider with the hunter's theme choice (and a Text size, when
 * given) saved on a test database, so it draws exactly as it would after choosing them in
 * Settings. ThemeProvider renders nothing until the choice is loaded: wait for the screen's content.
 */
export async function inTheme(
  ui: ReactElement,
  preference: AppThemePreference,
  textSize?: TextSizePreference,
) {
  const db = createTestDatabase();
  await migrate(db, migrations);
  await saveThemePreference(db, preference);
  if (textSize) await saveTextSize(db, textSize);
  return <ThemeProvider db={db}>{ui}</ThemeProvider>;
}

/** Renders `ui` in `theme` (inTheme) and waits for its words to draw. */
export async function renderInTheme(theme: Theme, ui: ReactElement) {
  const view = await render(await inTheme(ui, theme.colorScheme));
  await screen.findAllByText(/./);
  return view;
}

/** Style keys and props that carry a colour (text, fills, edges, icons, placeholders). */
const COLOR_PROPS = [
  'color',
  'fill',
  'stroke',
  'placeholderTextColor',
  'tintColor',
  // A field's caret and selection (the system's blue where a field leaves them unset).
  'selectionColor',
  'cursorColor',
];
const NOT_A_COLOR = new Set(['transparent', 'none', 'currentColor']);

function colorsOf(node: TestInstance): [string, string][] {
  const style = (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
  const fromStyle = Object.entries(style).filter(([key]) => key === 'color' || /Color$/.test(key));
  const fromProps = COLOR_PROPS.map((key) => [key, node.props[key]] as const);
  return [...fromStyle, ...fromProps].filter(
    (pair): pair is [string, string] => typeof pair[1] === 'string' && !NOT_A_COLOR.has(pair[1]),
  );
}

/** Every colour drawn on the rendered screen (text, fills, edges, icons), as written. */
export function colorsOnScreen(container: TestInstance): string[] {
  return container.queryAll(() => true).flatMap((node) => colorsOf(node).map(([, value]) => value));
}

/**
 * Imagery, not interface: the basemap thumbnails in the layers sheet are little pictures of
 * the map, drawn the way the map draws its imagery (docs/DESIGN.md "Palette").
 */
const imagery = (theme: ThemeName) => {
  const picture = mapPictures[theme];
  return [
    ...Object.values(basemapSwatch).map((hex) => imageryColor(hex, picture)),
    // The red light veil over a thumbnail's tiles (imageryVeil).
    ...(picture.imagery ? [picture.imagery.veil] : []),
  ];
};

/**
 * The map's own picture in a theme (the same in dark and daylight; red light's own reds): its
 * text and halo (HaloText), the shared shapes' colour and the public land classes' swatches as
 * the map draws them. Allowed only for chrome drawn on the map.
 */
export const mapPictureColors = (theme: ThemeName) => {
  const picture = mapPictures[theme];
  return [
    picture.text,
    picture.halo,
    picture.shared.color,
    picture.shared.halo,
    ...Object.values(publicLand.colors).map((hex) => imageryColor(hex, picture)),
  ];
};

/**
 * Every colour on the rendered screen that is not one of `theme`'s colours as the app draws them
 * (`uiThemes`: its tokens by shadcn name and its effect colours, the HUD's fill and edge and the
 * scrim), imagery or `also` (mapPictureColors for chrome on the map), for
 * example a static dark colour left behind in the light theme. Empty when the screen follows
 * the theme.
 */
export function offThemeColors(
  container: TestInstance,
  theme: ThemeName,
  also: readonly string[] = [],
): string[] {
  const allowed = new Set(
    [...Object.values(uiThemes[theme].colors), ...imagery(theme), ...also].map((value) =>
      value.toUpperCase(),
    ),
  );
  return container
    .queryAll(() => true)
    .flatMap((node) =>
      colorsOf(node)
        .filter(([, value]) => !allowed.has(value.toUpperCase()))
        .map(([key, value]) => `${node.type} ${key} ${value}`),
    );
}
