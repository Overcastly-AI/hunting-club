// The club's zones and property line as MapLibre layers (docs/DESIGN.md "Map chrome" 7,
// `zoneOutline`, `mapChrome.lines.property`): one definition for every MapLibre map that draws
// them, the app's (ZonesLayer and PropertyLineLayer, on the Map tab, the clubhouse board and the
// club map editor) and the web's (clubLayers.ts). A subpath of its own
// (@huntclub/shared/clubLayers), not in the index: it reads the design tokens' colours, which the
// Lambdas' builds never need.
import { stylePictures, zoneOutline, type MapPicture } from '@huntclub/design/colors';
import type { ThemeName } from '@huntclub/design/basemaps';
import { mapChrome } from '@huntclub/design/mapChrome';

import { edgeDashes, type DashLayout, type EdgeDash } from './edgeDashes';
import { stylePalette, type MapStyleLayer } from './mapStyle';
import { styleIdFor, type BasemapBase } from './mapStyleChoice';

/**
 * The picture everything drawn on a map takes (the club's marks, every word and its halo, the
 * footer line): its style's (`stylePictures`), with the style's own zone colours where it has
 * them (Night Scout's, UI review 2026-12-08: the light band made the dark map's zones look styled
 * for a light one). The app's and the web's maps alike.
 */
export function mapStylePicture(base: BasemapBase, theme: ThemeName): MapPicture {
  const picture = stylePictures[styleIdFor(base, theme)];
  const { zone, propertyLine } = stylePalette(base, theme);
  if (!zone && !propertyLine) return picture;
  return {
    ...picture,
    ...(zone ? { zone } : {}),
    // Night Scout's dimmer line (UI review 2026-12-09: the hi-vis line glared on the dark style).
    ...(propertyLine ? { line: { ...picture.line, opacity: propertyLine.opacity } } : {}),
  };
}

/** How a zone's edge is cut into dashes (`edgeDashes`): `zoneOutline`'s dash, gap and zooms. */
export const ZONE_DASHES: DashLayout = {
  dash: zoneOutline.dash,
  gap: zoneOutline.gap,
  zooms: zoneOutline.dashZooms,
};

/**
 * The dashes a map shows at its zoom (`edgeDashes`): those laid for it. A filter, not a layer per
 * zoom, so the dashes are one layer over the halo.
 */
export const DASHES_AT_ZOOM: unknown[] = [
  'all',
  ['>=', ['zoom'], ['get', 'minZoom']],
  ['<', ['zoom'], ['get', 'maxZoom']],
];

/** The zones' edges as dash geometry (`ZONE_DASHES`), the source of the dashes layer. */
export const zoneDashes = (boundaries: readonly { coordinates: unknown }[]): EdgeDash[] =>
  edgeDashes(boundaries, ZONE_DASHES);

/** A zone's colour and the light band under its dashes (a theme's `mapPictures[...].zone`). */
export interface ZoneColors {
  color: string;
  halo: string;
}

/**
 * The club's zones' layers: on the source `id` (the zones' polygons) a light wash of the zone
 * colour and a wider light halo along the edge (drawn whole on Topo's light paper, `onLight`),
 * and on `${id}-dashes` (their `zoneDashes`) the 2 px dashed edge in the zone colour, laid as
 * geometry: on Android's software GL neither a `line-dasharray` nor symbol icons draw anything,
 * while a plain line does. `opacity` (Layers' Low, Medium or Full) fades all three together.
 */
export function zoneLayers(
  id: string,
  colors: ZoneColors,
  { onLight, opacity = 1 }: { onLight: boolean; opacity?: number },
): { shapes: MapStyleLayer[]; dashes: MapStyleLayer[] } {
  const { halo } = zoneOutline;
  return {
    shapes: [
      {
        id: `${id}-wash`,
        type: 'fill',
        source: id,
        paint: { 'fill-color': colors.color, 'fill-opacity': zoneOutline.fillOpacity * opacity },
      },
      {
        id: `${id}-halo`,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': colors.halo,
          'line-width': halo.width,
          'line-opacity': (onLight ? zoneOutline.onLight.haloOpacity : halo.opacity) * opacity,
        },
      },
    ],
    dashes: [
      {
        id: `${id}-dashes`,
        type: 'line',
        source: `${id}-dashes`,
        filter: DASHES_AT_ZOOM,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': colors.color,
          'line-width': zoneOutline.width,
          ...(opacity < 1 ? { 'line-opacity': opacity } : {}),
        },
      },
    ],
  };
}

/** The feature property that marks an occupied zone (a hunter sharing zone only is in it). */
export const ZONE_OCCUPIED_PROP = 'occupied';

/**
 * The stronger wash on zones with a hunter sharing zone only in them, on the zones' source `id`
 * (features with `occupied: true`): drawn over the light wash, under the outline.
 */
export function occupiedZoneLayer(
  id: string,
  colors: ZoneColors,
  { opacity = 1 }: { opacity?: number } = {},
): MapStyleLayer {
  return {
    id: `${id}-occupied`,
    type: 'fill',
    source: id,
    filter: ['==', ['get', ZONE_OCCUPIED_PROP], true],
    paint: {
      'fill-color': colors.color,
      'fill-opacity': (zoneOutline.occupiedFillOpacity - zoneOutline.fillOpacity) * opacity,
    },
  };
}

/**
 * The club's property line's layers on the source `id` (its polygon), bottom first: the dark
 * casing (`${id}-casing`), then the heavy stroke in the theme's property colour (`${id}-stroke`),
 * both solid and whole on every basemap (`mapChrome.lines.property`; a theme's
 * `mapPictures[...].line`: hi-vis yellow-green on its casing, red light's reds), so the line never
 * reads as a road on Hybrid's aerial nor fades on Topo's paper.
 */
export function propertyLineLayers(id: string, colors: MapPicture['line']): MapStyleLayer[] {
  const { width, casing } = mapChrome.lines.property;
  const layout = { 'line-join': 'round', 'line-cap': 'round' };
  const dim = colors.opacity === undefined ? {} : { 'line-opacity': colors.opacity };
  return [
    {
      id: `${id}-casing`,
      type: 'line',
      source: id,
      layout,
      paint: { 'line-color': colors.casing, 'line-width': casing, ...dim },
    },
    {
      id: `${id}-stroke`,
      type: 'line',
      source: id,
      layout,
      paint: { 'line-color': colors.stroke, 'line-width': width, ...dim },
    },
  ];
}
