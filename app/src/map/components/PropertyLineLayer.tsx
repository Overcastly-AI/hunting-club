import type { Polygon } from '@huntclub/shared';
import { propertyLineLayers } from '@huntclub/shared/clubLayers';
import { GeoJSONSource } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { useClubMarkPicture } from '../mapStyleTheme';
import { StyleLayer } from './AreasLayer';

/**
 * The club's property lines (every active property's): the shared `propertyLineLayers` (the web draws the same), heavy and
 * solid in the theme's property colour over a whole dark casing on every basemap (red light's
 * reds in red light: the map style's theme, `useClubMarkPicture`). The Map tab draws it for every member, the clubhouse
 * board too, and the club map editor while an admin changes it.
 *
 * Every layer is keyed by its id, so React never hands one layer's id to another (MapLibre
 * refuses "`id` cannot be changed").
 */
export function PropertyLineLayer({ id, shapes }: { id: string; shapes: readonly Polygon[] }) {
  const picture = useClubMarkPicture().line;
  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: shapes.map((shape) => ({
        type: 'Feature',
        properties: {},
        geometry: shape as unknown as GeoJSON.Geometry,
      })),
    }),
    [shapes],
  );
  return (
    <GeoJSONSource key={id} id={id} data={data}>
      {propertyLineLayers(id, picture).map((layer) => (
        <StyleLayer key={layer.id} layer={layer} />
      ))}
    </GeoJSONSource>
  );
}
