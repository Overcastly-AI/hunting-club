// The club's zones and property lines as MapLibre layers, drawn over everything in the style on
// every web map, flat and tilted (on the raised ground they drape over the terrain); the stands
// and names ride on the map as markers (ClubMap's ClubMarkers). The zones are the shared
// `zoneLayers` (the app's ZonesLayer draws them too); a zone lit up from its row beside the map
// is drawn solid in `primary` over a stronger wash (mapChrome.lines.hotZone) on the same halo;
// the property line is the shared `propertyLineLayers` (the app's PropertyLineLayer draws it too).
import { mapChrome, themes, type MapPicture } from '@huntclub/design';
import type { MapStyle, MapStyleLayer, MapStyleSource } from '@huntclub/shared';
import { zoneDashes, zoneLayers, propertyLineLayers } from '@huntclub/shared/clubLayers';
import type { ThemeName } from '@huntclub/design/basemaps';

/** The source and layer ids of the club's own drawing (above everything the style draws). */
export const CLUB_LAYER_IDS = {
  zones: 'club-zones',
  hotZone: 'club-zone-hot',
  line: 'club-line',
} as const;

/** What the club draws on a map. */
export interface ClubDrawing {
  /** Each zone's id and boundary (a GeoJSON Polygon or MultiPolygon). */
  zones: readonly { id: string; boundary: { coordinates: unknown } }[];
  /** Every property's line (a GeoJSON Polygon or MultiPolygon). */
  lines: readonly { coordinates: unknown }[];
  /** The zone lit up from its row beside the map. */
  hotZoneId: string | null;
  /** Club zones' opacity (Layers' Low, Medium or Full). */
  zoneOpacity: number;
  /** The map style's theme (Night Scout's dark, Red light's red, else the page's). */
  theme: ThemeName;
  /** The picture the club's marks draw in on this style (shared `clubMarkPicture`). */
  picture: MapPicture;
  /** A light map (Topo's paper): the zones' halo is drawn whole. */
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

/** The lit-up zone's layers on `id`: the zones' own halo, a stronger wash and a solid edge. */
function hotZoneLayers(id: string, club: ClubDrawing): MapStyleLayer[] {
  const { hotZone } = mapChrome.lines;
  const primary = themes[club.theme].colors.accent;
  const halo = zoneLayers(id, club.picture.zone, {
    onLight: club.light,
    opacity: club.zoneOpacity,
  }).shapes.filter((layer) => layer.id === `${id}-halo`);
  return [
    ...halo,
    {
      id: `${id}-wash`,
      type: 'fill',
      source: id,
      paint: { 'fill-color': primary, 'fill-opacity': hotZone.fillOpacity * club.zoneOpacity },
    },
    {
      id: `${id}-edge`,
      type: 'line',
      source: id,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': primary,
        'line-width': hotZone.width,
        ...(club.zoneOpacity < 1 ? { 'line-opacity': club.zoneOpacity } : {}),
      },
    },
  ];
}

/** `style` with the club's zones and property lines drawn over everything in it. */
export function withClubLayers(style: MapStyle, club: ClubDrawing): MapStyle {
  const sources: Record<string, MapStyleSource> = { ...style.sources };
  const layers: MapStyleLayer[] = [...style.layers];
  const quiet = club.zones.filter((a) => a.id !== club.hotZoneId);
  const hot = club.zones.find((a) => a.id === club.hotZoneId);
  if (quiet.length > 0) {
    const id = CLUB_LAYER_IDS.zones;
    const zone = zoneLayers(id, club.picture.zone, {
      onLight: club.light,
      opacity: club.zoneOpacity,
    });
    sources[id] = geojson(quiet.map((a) => polygon(a.boundary)));
    sources[`${id}-dashes`] = geojson(zoneDashes(quiet.map((a) => a.boundary)));
    layers.push(...zone.shapes, ...zone.dashes);
  }
  if (hot) {
    const id = CLUB_LAYER_IDS.hotZone;
    sources[id] = geojson([polygon(hot.boundary)]);
    layers.push(...hotZoneLayers(id, club));
  }
  if (club.lines.length > 0) {
    const id = CLUB_LAYER_IDS.line;
    sources[id] = geojson(club.lines.map(polygon));
    layers.push(...propertyLineLayers(id, club.picture.line));
  }
  return { ...style, sources, layers };
}
