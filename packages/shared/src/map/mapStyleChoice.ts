// The part of a hunter's layer choices that names the map's style (its basemap and the theme it
// draws in), and which style that is: small and on its own, so a placeholder can fill a map's
// place with the style's ground (MAP_STYLE_ATTRIBUTE) before the layer catalog (mapLayers.ts) or
// the style builder (mapStyle.ts) has loaded. Both build on these.
import type { BasemapStyleId } from '@huntclub/design/basemaps';
import { THEME_NAMES, type ThemeName } from '@huntclub/design/themeNames';

/**
 * What a basemap is drawn on: the USGS aerial, or the paper of the vector styles (Hunt Topo, and
 * Night Scout in the dark).
 */
export const BASEMAP_BASES = ['imagery', 'paper'] as const;
export type BasemapBase = (typeof BASEMAP_BASES)[number];

export const BASEMAP_LAYER_IDS = ['hybrid', 'topo', 'aerial'] as const;
export type BasemapLayerId = (typeof BASEMAP_LAYER_IDS)[number];

/** What each basemap layer is drawn on (its catalog entry's `base`, mapLayers.ts). */
export const BASEMAP_LAYER_BASES: Record<BasemapLayerId, BasemapBase> = {
  hybrid: 'imagery',
  topo: 'paper',
  aerial: 'imagery',
};

/**
 * The basemap every map starts on, in the app and on the web: Hunt Hybrid (owner decision,
 * 2026-12-05), the aerial a hunter finds their land on, with its roads, water and names.
 */
export const DEFAULT_BASEMAP_LAYER: BasemapLayerId = 'hybrid';

/** The choices that name the map's style (part of `LayerChoices`). */
export type MapStyleChoice = {
  basemap: BasemapLayerId;
  /**
   * The theme the chosen style always draws in (Night Scout: dark, Red light: red; MAP_STYLES),
   * else null: the map follows the app's theme (Topo is Night Scout in the dark). Null in a record
   * stored before it existed.
   */
  styleTheme: ThemeName | null;
};

/** The catalog's defaults: Hybrid, in the app's theme. */
export const DEFAULT_MAP_STYLE_CHOICE: MapStyleChoice = {
  basemap: DEFAULT_BASEMAP_LAYER,
  styleTheme: null,
};

/** Whether a stored value is one of a list's. */
export const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/**
 * The style part of stored choices read back (as `parseLayerChoices` reads the rest): a missing,
 * unknown or malformed basemap or style theme falls back to the default's.
 */
export function parseMapStyleChoice(
  raw: unknown,
  defaults: MapStyleChoice = DEFAULT_MAP_STYLE_CHOICE,
): MapStyleChoice {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    basemap: isOneOf(BASEMAP_LAYER_IDS, record.basemap) ? record.basemap : defaults.basemap,
    styleTheme: isOneOf(THEME_NAMES, record.styleTheme) ? record.styleTheme : defaults.styleTheme,
  };
}

/**
 * The theme the map is drawn in: the chosen style's own, else the app's. The app's red light wins
 * over every style, so nothing on the map is bright before dawn.
 */
export const mapTheme = (styleTheme: ThemeName | null, appTheme: ThemeName): ThemeName =>
  appTheme === 'red' ? 'red' : (styleTheme ?? appTheme);

/** Which style a base is drawn as in a theme. */
export function styleIdFor(base: BasemapBase, theme: ThemeName): BasemapStyleId {
  if (theme === 'red') return 'redLight';
  if (base === 'imagery') return 'hybrid';
  return theme === 'dark' ? 'nightScout' : 'topo';
}

/**
 * The style a club map draws for its layer choices in the app's theme (the chosen style's own
 * theme, else the app's): what names its ground colour while its tiles load (`MAP_STYLE_ATTRIBUTE`).
 */
export const mapStyleIdOf = (choices: MapStyleChoice, appTheme: ThemeName): BasemapStyleId =>
  styleIdFor(BASEMAP_LAYER_BASES[choices.basemap], mapTheme(choices.styleTheme, appTheme));
