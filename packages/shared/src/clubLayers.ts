// The club's areas as MapLibre layers (docs/DESIGN.md "Map chrome" 7, `areaOutline`): one
// definition for every MapLibre map that draws them, the app's (AreasLayer, on the Map tab, the
// clubhouse board and the club map editor) and the web's while it is tilted to 3D (its flat map
// draws them in SVG from the same tokens). A subpath of its own (@huntclub/shared/clubLayers),
// not in the index: it reads the design tokens' colours, which the Lambdas' builds never need.
import { areaOutline } from '@huntclub/design/colors';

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
