// The club's areas and property line as MapLibre layers, for the map tilted to 3D: the SVG plan
// over a flat map cannot follow the raised ground, so while tilted MapLibre drapes them on the
// terrain itself (the stands and names ride on it as markers, ClubMap's TiltedMarkers). Drawn
// from the same tokens as the flat map's SVG (AreaShape, PropertyLine): the shared `areaLayers`
// (the app's too), and the property line's `mapLine` over its `mapCasing` (mapChrome.lines).
import { mapChrome, mapPictures, themes } from '@huntclub/design';
import type { MapStyle, MapStyleLayer, MapStyleSource } from '@huntclub/shared';
import { areaDashes, areaLayers } from '@huntclub/shared/clubLayers';
import type { ColorTheme } from '../theme/useColorTheme';

/** The source and layer ids of the club's own drawing (above everything the style draws). */
export const CLUB_LAYER_IDS = { areas: 'club-areas', line: 'club-line' } as const;

/** What the club draws on a tilted map. */
export interface ClubDrawing {
  /** Each area's boundary (a GeoJSON Polygon or MultiPolygon). */
  areas: readonly { boundary: { coordinates: unknown } }[];
  /** The property line (a GeoJSON Polygon), if there is one. */
  boundary: { coordinates: unknown } | null;
  /** Club areas' opacity (Layers' Low, Medium or Full). */
  areaOpacity: number;
  theme: ColorTheme;
  /** A light map (Topo's paper): the halo and casing are drawn whole. */
  light: boolean;
}

const geojson = (features: unknown[]): MapStyleSource => ({
  type: 'geojson',
  data: { type: 'FeatureCollection', features },
});

const polygon = (shape: { coordinates: unknown }) => ({
  type: 'Feature',
  properties: {},
  geometry: shape,
});

/** `style` with the club's areas and property line drawn over everything in it. */
export function withClubLayers(style: MapStyle, club: ClubDrawing): MapStyle {
  const sources: Record<string, MapStyleSource> = { ...style.sources };
  const layers: MapStyleLayer[] = [...style.layers];
  if (club.areas.length > 0) {
    const id = CLUB_LAYER_IDS.areas;
    const area = areaLayers(id, mapPictures[club.theme].area, {
      onLight: club.light,
      opacity: club.areaOpacity,
    });
    sources[id] = geojson(club.areas.map((a) => polygon(a.boundary)));
    sources[`${id}-dashes`] = geojson(areaDashes(club.areas.map((a) => a.boundary)));
    layers.push(...area.shapes, ...area.dashes);
  }
  if (club.boundary) {
    const id = CLUB_LAYER_IDS.line;
    const line = mapChrome.lines.property;
    const { mapLine, mapCasing } = themes[club.theme].colors;
    sources[id] = geojson([polygon(club.boundary)]);
    layers.push(
      {
        id: `${id}-casing`,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': mapCasing,
          'line-width': line.casing,
          'line-opacity': club.light ? 1 : line.casingOpacity,
        },
      },
      {
        id: `${id}-stroke`,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round' },
        paint: { 'line-color': mapLine, 'line-width': line.width },
      },
    );
  }
  return { ...style, sources, layers };
}
