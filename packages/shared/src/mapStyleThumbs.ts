// The basemap thumbnails in Layers (mapStyle.ts): each one's asset name and where they are drawn.

import { THEME_NAMES, type ThemeName } from '@huntclub/design/basemaps';
import { BASEMAP_LAYERS, type MapStyleEntry } from './mapLayers';
import { mapTheme, styleIdFor, type BasemapLayerId } from './mapStyleChoice';

/**
 * A basemap's thumbnail in Layers in a theme: a still render of its style (the web's
 * scripts/basemap-thumbs.ts draws each with MapLibre in headless Chromium over BASEMAP_THUMB_AT),
 * the asset packages/shared/assets/basemaps/<name>.jpg. Hybrid in the dark and in daylight are
 * one picture; Topo is Night Scout's in the dark.
 */
export const basemapThumbName = (basemap: BasemapLayerId, theme: ThemeName): string =>
  `${basemap}-${styleIdFor(BASEMAP_LAYERS[basemap].base, theme)}`;

/** Every thumbnail there is, one per basemap and style it can be drawn in. */
export const BASEMAP_THUMB_NAMES: readonly string[] = [
  ...new Set(
    (Object.keys(BASEMAP_LAYERS) as BasemapLayerId[]).flatMap((basemap) =>
      THEME_NAMES.map((theme) => basemapThumbName(basemap, theme)),
    ),
  ),
];

/**
 * Cheaha, Alabama's high point (in Talladega National Forest), [lon, lat]: where a built tile
 * archive is checked (infra) and the map render check is drawn (web/scripts/map-renders.ts).
 */
export const CHEAHA: [lon: number, lat: number] = [-85.8086, 33.4853];

/**
 * Where the thumbnails are drawn: Cheaha, Alabama's high point, just east of the summit so the
 * state park's open ground, the national forest's timber, the shading on the ridge, creeks,
 * trails and the park edge are all in the picture, at MapLibre zoom 13, over 216 x 144 CSS px
 * (basemap-thumbs.ts sets the pixel ratio that makes it the 96 x 64 thumbnail at 3x).
 */
export const BASEMAP_THUMB_AT = {
  center: [-85.804, 33.4858] as [number, number],
  zoom: 13,
  width: 216,
  height: 144,
} as const;

/** A style's thumbnail under the app's theme (the asset `basemapThumbName` names). */
export const mapStyleThumb = (entry: MapStyleEntry, appTheme: ThemeName): string =>
  basemapThumbName(entry.basemap, mapTheme(entry.theme, appTheme));
