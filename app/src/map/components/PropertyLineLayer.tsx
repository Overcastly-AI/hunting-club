import type { Polygon } from '@huntclub/shared';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { boundary as line, useMapPicture } from '../../theme';

/**
 * The club's property line (docs/DESIGN.md: white at 85% with a 1 px orange inner line; on the
 * light Topo basemap wider and solid over a dark halo, `boundary.onLight`; red light's reds in red
 * light, `useMapPicture`), from the shared tokens. The
 * Map tab draws it for every member, and the club map editor while an admin changes it.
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
    <GeoJSONSource id={id} data={data}>
      {onLight ? (
        <Layer
          id={`${id}-halo`}
          type="line"
          paint={{ 'line-color': picture.onLight.halo, 'line-width': line.onLight.haloWidth }}
        />
      ) : null}
      <Layer
        id={`${id}-stroke`}
        type="line"
        paint={{
          'line-color': onLight ? picture.onLight.stroke : picture.stroke,
          'line-width': onLight ? line.onLight.width : line.width,
        }}
      />
      <Layer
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
