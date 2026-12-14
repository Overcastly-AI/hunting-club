import { mapChrome, mapLabelText, sharedMark } from '@huntclub/design';
import { SharedShapeKind, type SharedShapeData } from '@huntclub/mesh';
import {
  GeoJSONSource,
  Layer,
  Marker,
  type FilterSpecification,
} from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';

import { makeUiStyles, mapPictureOf, useMapPicture } from '../../theme';
import { MapLabel } from './MapLabel';

/** A shape to draw, with an id unique on its map (its chat item id). */
export type DrawnSharedShape = { id: string; shape: SharedShapeData };

type SharedShapesLayerProps = {
  /** The source's id: one per map. */
  id: string;
  shapes: readonly DrawnSharedShape[];
};

const ZONES: FilterSpecification = ['==', ['geometry-type'], 'Polygon'];

/** A shape as GeoJSON: a zone a closed ring, a line a line string, a pin a point. */
export function sharedShapeGeometry(shape: SharedShapeData): GeoJSON.Geometry {
  const coordinates = shape.points.map((p) => [p.lon, p.lat]);
  if (shape.shape === SharedShapeKind.Area)
    return { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]!]] };
  if (shape.shape === SharedShapeKind.Line) return { type: 'LineString', coordinates };
  return { type: 'Point', coordinates: coordinates[0]! };
}

/**
 * Pins, lines and areas shared in direct messages (`sharedMark`): lines and zone edges one solid
 * line in flagging-tape pink over the map's dark halo, zones with a light wash of it, pins a pink
 * diamond, and each label 13 px on the map's halo. Club zones are dashed violet on a light halo
 * and stands are rounded squares, so a shared shape never reads as the club's own. Drawn only in
 * a conversation's overlay on the Map tab and in the composer that draws one; never on the club
 * map or anyone else's. It takes no taps.
 */
export function SharedShapesLayer({ id, shapes }: SharedShapesLayerProps) {
  const features = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: shapes
        .filter((s) => s.shape.shape !== SharedShapeKind.Pin && s.shape.points.length > 1)
        .map((s) => ({
          type: 'Feature' as const,
          properties: { id: s.id },
          geometry: sharedShapeGeometry(s.shape),
        })),
    }),
    [shapes],
  );
  const picture = useMapPicture().shared;
  return (
    <>
      {features.features.length ? (
        <GeoJSONSource id={id} data={features}>
          <Layer
            id={`${id}-wash`}
            type="fill"
            filter={ZONES}
            paint={{ 'fill-color': picture.color, 'fill-opacity': sharedMark.fillOpacity }}
          />
          <Layer
            id={`${id}-halo`}
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': picture.halo, 'line-width': sharedMark.halo.width }}
          />
          <Layer
            id={`${id}-line`}
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': picture.color, 'line-width': sharedMark.width }}
          />
        </GeoJSONSource>
      ) : null}
      {shapes.map((s) => (
        <SharedShapeMark key={s.id} sourceId={id} drawn={s} />
      ))}
    </>
  );
}

/** A pin's diamond, or a line or zone's label at its first point; each with its label, if any. */
function SharedShapeMark({ sourceId, drawn: s }: { sourceId: string; drawn: DrawnSharedShape }) {
  const styles = useStyles();
  const at = s.shape.points[0];
  if (!at) return null;
  const pin = s.shape.shape === SharedShapeKind.Pin;
  if (!pin && !s.shape.label) return null;
  return (
    <Marker
      id={`${sourceId}-mark-${s.id}`}
      lngLat={[at.lon, at.lat]}
      anchor={pin ? 'top' : 'bottom'}
      // A pin's diamond sits on its point, its label under it.
      {...(pin ? { offset: [0, -sharedMark.pin / 2] as [number, number] } : {})}
    >
      <View pointerEvents="none" style={styles.mark} testID="shared-shape-mark">
        {pin ? <PinDiamond /> : null}
        {s.shape.label ? (
          <MapLabel text={mapLabelText(s.shape.label).text} pointerEvents="none" />
        ) : null}
      </View>
    </Marker>
  );
}

/** A pin: a diamond in the shared colour, edged in the map's halo. */
export function PinDiamond() {
  return <View testID="shared-pin" style={useStyles().diamond} />;
}

const SIDE = sharedMark.pin / Math.SQRT2;

const useStyles = makeUiStyles((ui) => ({
  mark: { alignItems: 'center', maxWidth: mapChrome.labels.maxWidth },
  diamond: {
    width: SIDE,
    height: SIDE,
    margin: (sharedMark.pin - SIDE) / 2,
    transform: [{ rotate: '45deg' }],
    backgroundColor: mapPictureOf(ui).shared.color,
    borderColor: mapPictureOf(ui).shared.halo,
    borderWidth: sharedMark.pinEdge,
  },
}));
