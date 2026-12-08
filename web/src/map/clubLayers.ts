// The club's areas and property lines as MapLibre layers, drawn over everything in the style on
// every web map, flat and tilted (on the raised ground they drape over the terrain); the stands
// and names ride on the map as markers (ClubMap's ClubMarkers). The areas are the shared
// `areaLayers` (the app's AreasLayer draws them too); an area lit up from its row beside the map
// is drawn solid in `primary` over a stronger wash (mapChrome.lines.hotArea) on the same halo;
// the property line is the shared `propertyLineLayers` (the app's PropertyLineLayer draws it too).
import { mapChrome, mapPictures, themes } from '@huntclub/design';
import type { MapStyle, MapStyleLayer, MapStyleSource } from '@huntclub/shared';
import { areaDashes, areaLayers, propertyLineLayers } from '@huntclub/shared/clubLayers';
import type { ThemeName } from '@huntclub/design/basemaps';

/** The source and layer ids of the club's own drawing (above everything the style draws). */
export const CLUB_LAYER_IDS = {
  areas: 'club-areas',
  hotArea: 'club-area-hot',
  line: 'club-line',
} as const;

/** What the club draws on a map. */
export interface ClubDrawing {
  /** Each area's id and boundary (a GeoJSON Polygon or MultiPolygon). */
  areas: readonly { id: string; boundary: { coordinates: unknown } }[];
  /** Every property's line (a GeoJSON Polygon or MultiPolygon). */
  lines: readonly { coordinates: unknown }[];
  /** The area lit up from its row beside the map. */
  hotAreaId: string | null;
  /** Club areas' opacity (Layers' Low, Medium or Full). */
  areaOpacity: number;
  /** The map style's theme (Night Scout's dark, Red light's red, else the page's). */
  theme: ThemeName;
  /** A light map (Topo's paper): the areas' halo is drawn whole. */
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

/** The lit-up area's layers on `id`: the areas' own halo, a stronger wash and a solid edge. */
function hotAreaLayers(id: string, club: ClubDrawing): MapStyleLayer[] {
  const { hotArea } = mapChrome.lines;
  const primary = themes[club.theme].colors.accent;
  const halo = areaLayers(id, mapPictures[club.theme].area, {
    onLight: club.light,
    opacity: club.areaOpacity,
  }).shapes.filter((layer) => layer.id === `${id}-halo`);
  return [
    ...halo,
    {
      id: `${id}-wash`,
      type: 'fill',
      source: id,
      paint: { 'fill-color': primary, 'fill-opacity': hotArea.fillOpacity * club.areaOpacity },
    },
    {
      id: `${id}-edge`,
      type: 'line',
      source: id,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': primary,
        'line-width': hotArea.width,
        ...(club.areaOpacity < 1 ? { 'line-opacity': club.areaOpacity } : {}),
      },
    },
  ];
}

/** `style` with the club's areas and property lines drawn over everything in it. */
export function withClubLayers(style: MapStyle, club: ClubDrawing): MapStyle {
  const sources: Record<string, MapStyleSource> = { ...style.sources };
  const layers: MapStyleLayer[] = [...style.layers];
  const quiet = club.areas.filter((a) => a.id !== club.hotAreaId);
  const hot = club.areas.find((a) => a.id === club.hotAreaId);
  if (quiet.length > 0) {
    const id = CLUB_LAYER_IDS.areas;
    const area = areaLayers(id, mapPictures[club.theme].area, {
      onLight: club.light,
      opacity: club.areaOpacity,
    });
    sources[id] = geojson(quiet.map((a) => polygon(a.boundary)));
    sources[`${id}-dashes`] = geojson(areaDashes(quiet.map((a) => a.boundary)));
    layers.push(...area.shapes, ...area.dashes);
  }
  if (hot) {
    const id = CLUB_LAYER_IDS.hotArea;
    sources[id] = geojson([polygon(hot.boundary)]);
    layers.push(...hotAreaLayers(id, club));
  }
  if (club.lines.length > 0) {
    const id = CLUB_LAYER_IDS.line;
    sources[id] = geojson(club.lines.map(polygon));
    layers.push(...propertyLineLayers(id, mapPictures[club.theme].line));
  }
  return { ...style, sources, layers };
}
