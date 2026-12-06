import type { Polygon } from '@huntclub/shared';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { boundary as line, useMapPicture } from '../../theme';

/**
 * The club's property line (docs/DESIGN.md: white at 85% with a 1 px orange inner line; on the
 * light Topo basemap wider and solid over a dark halo, `boundary.onLight`; red light's reds in red
 * light, `useMapPicture`), from the shared tokens. The
 * Map tab draws it for every member, and the club map editor while an admin changes it.
 *
 * Every layer is keyed by its id: a source drops the absent halo and hands the rest to React by
 * position, so unkeyed, switching to or from Topo would give the stroke the halo's id, which
 * MapLibre refuses ("`id` cannot be changed").
 */
export function PropertyLineLayer({
  id,
  shape,
  onLight,
}: {
  id: string;
  shape: Polygon;
  onLight: boolean;
}) {
  const picture = useMapPicture().line;
  const data = useMemo<GeoJSON.Feature>(
    () => ({ type: 'Feature', properties: {}, geometry: shape as unknown as GeoJSON.Geometry }),
    [shape],
  );
  return (
    <GeoJSONSource key={id} id={id} data={data}>
      {onLight ? (
        <Layer
          key={`${id}-halo`}
          id={`${id}-halo`}
          type="line"
          paint={{ 'line-color': picture.onLight.halo, 'line-width': line.onLight.haloWidth }}
        />
      ) : null}
      <Layer
        key={`${id}-stroke`}
        id={`${id}-stroke`}
        type="line"
        paint={{
          'line-color': onLight ? picture.onLight.stroke : picture.stroke,
          'line-width': onLight ? line.onLight.width : line.width,
        }}
      />
      <Layer
        key={`${id}-inner`}
        id={`${id}-inner`}
        type="line"
        paint={{
          'line-color': picture.innerLine,
          'line-width': onLight ? line.onLight.innerLineWidth : line.innerLineWidth,
        }}
      />
    </GeoJSONSource>
  );
}
