// The club's areas and property line as MapLibre layers (docs/DESIGN.md "Map chrome" 7,
// `areaOutline`, `mapChrome.lines.property`): one definition for every MapLibre map that draws
// them, the app's (AreasLayer and PropertyLineLayer, on the Map tab, the clubhouse board and the
// club map editor) and the web's (clubLayers.ts). A subpath of its own
// (@huntclub/shared/clubLayers), not in the index: it reads the design tokens' colours, which the
// Lambdas' builds never need.
import { areaOutline, type MapPicture } from '@huntclub/design/colors';
import { mapChrome } from '@huntclub/design/mapChrome';

import { edgeDashes, type DashLayout, type EdgeDash } from './edgeDashes';
import type { MapStyleLayer } from './mapStyle';

/** How an area's edge is cut into dashes (`edgeDashes`): `areaOutline`'s dash, gap and zooms. */
export const AREA_DASHES: DashLayout = {
  dash: areaOutline.dash,
  gap: areaOutline.gap,
  zooms: areaOutline.dashZooms,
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

/** The areas' edges as dash geometry (`AREA_DASHES`), the source of the dashes layer. */
export const areaDashes = (boundaries: readonly { coordinates: unknown }[]): EdgeDash[] =>
  edgeDashes(boundaries, AREA_DASHES);

/** An area's colour and the light band under its dashes (a theme's `mapPictures[...].area`). */
export interface AreaColors {
  color: string;
  halo: string;
}

/**
 * The club's areas' layers: on the source `id` (the areas' polygons) a light wash of the area
 * colour and a wider light halo along the edge (drawn whole on Topo's light paper, `onLight`),
 * and on `${id}-dashes` (their `areaDashes`) the 2 px dashed edge in the area colour, laid as
 * geometry: on Android's software GL neither a `line-dasharray` nor symbol icons draw anything,
 * while a plain line does. `opacity` (Layers' Low, Medium or Full) fades all three together.
 */
export function areaLayers(
  id: string,
  colors: AreaColors,
  { onLight, opacity = 1 }: { onLight: boolean; opacity?: number },
): { shapes: MapStyleLayer[]; dashes: MapStyleLayer[] } {
  const { halo } = areaOutline;
  return {
    shapes: [
      {
        id: `${id}-wash`,
        type: 'fill',
        source: id,
        paint: { 'fill-color': colors.color, 'fill-opacity': areaOutline.fillOpacity * opacity },
      },
      {
        id: `${id}-halo`,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': colors.halo,
          'line-width': halo.width,
          'line-opacity': (onLight ? areaOutline.onLight.haloOpacity : halo.opacity) * opacity,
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
          'line-width': areaOutline.width,
          ...(opacity < 1 ? { 'line-opacity': opacity } : {}),
        },
      },
    ],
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
  return [
    {
      id: `${id}-casing`,
      type: 'line',
      source: id,
      layout,
      paint: { 'line-color': colors.casing, 'line-width': casing },
    },
    {
      id: `${id}-stroke`,
      type: 'line',
      source: id,
      layout,
      paint: { 'line-color': colors.stroke, 'line-width': width },
    },
  ];
}
