import { mapChrome } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  closesShape,
  cornerLabel,
  cornerTap,
  drawnPolygon,
  type DrawAction,
  type DrawState,
  type Polygon,
  type StandType,
} from '@huntclub/shared';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { boundary as line, makeStyles, radii, sizes } from '../../theme';
import { editCopy } from './copy';
import { useMapDrag, type MapFrame } from './useMapDrag';

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/**
 * The club's property line (docs/DESIGN.md: white at 85% with a 1 px orange inner line; on the
 * light Topo basemap wider and solid over a dark halo, `boundary.onLight`), from the shared tokens.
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
          paint={{ 'line-color': line.onLight.halo, 'line-width': line.onLight.haloWidth }}
        />
      ) : null}
      <Layer
        id={`${id}-stroke`}
        type="line"
        paint={{
          'line-color': onLight ? line.onLight.stroke : line.stroke,
          'line-width': onLight ? line.onLight.width : line.width,
        }}
      />
      <Layer
        id={`${id}-inner`}
        type="line"
        paint={{
          'line-color': line.innerLine,
          'line-width': onLight ? line.onLight.innerLineWidth : line.innerLineWidth,
        }}
      />
    </GeoJSONSource>
  );
}

/**
 * The shape being drawn: closed, it is the property line; open, a dashed line through its
 * corners (mapChrome.draw.line, as on the web).
 */
export function DrawnShape({ state, onLight }: { state: DrawState; onLight: boolean }) {
  const open = useMemo<GeoJSON.Feature>(
    () => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: state.corners },
    }),
    [state.corners],
  );
  if (state.closed) {
    return <PropertyLineLayer id="drawn-line" shape={drawnPolygon(state)} onLight={onLight} />;
  }
  if (state.corners.length < 2) return null;
  return (
    <GeoJSONSource id="drawn-open" data={open}>
      <Layer
        id="drawn-open-line"
        type="line"
        paint={{
          'line-color': line.stroke,
          'line-width': mapChrome.draw.line.width,
          'line-dasharray': [...mapChrome.draw.line.dash],
        }}
      />
    </GeoJSONSource>
  );
}

/**
 * Each corner of the shape being drawn: a dot in a 48 px square (mapChrome.draw, as on the web).
 * A tap selects it, or on the first corner closes the shape (the shared cornerTap); a drag
 * moves it, one Undo step per drag. The selected corner is the orange one.
 */
export function CornerHandles(props: {
  state: DrawState;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
}) {
  return (
    <>
      {props.state.corners.map(([lon, lat], index) => (
        <Marker key={index} id={`corner-${index}`} lngLat={[lon, lat]} anchor="center">
          <CornerHandle {...props} index={index} at={{ lat, lon }} />
        </Marker>
      ))}
    </>
  );
}

function CornerHandle({
  state,
  frame,
  dispatch,
  index,
  at,
}: {
  state: DrawState;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
  index: number;
  at: LatLon;
}) {
  const styles = useStyles();
  const drag = useMapDrag(at, frame, (to, first) =>
    dispatch({ type: 'move', index, to: lonLat(to), record: first }),
  );
  const selected = state.selected === index;
  const closes = closesShape(state, index);
  const radius = closes ? mapChrome.draw.closes : mapChrome.draw.corner;
  return (
    <View {...drag}>
      <Pressable
        testID="corner"
        accessibilityRole="button"
        accessibilityLabel={cornerLabel(state, index)}
        accessibilityState={{ selected }}
        onPress={() => dispatch(cornerTap(state, index))}
        style={styles.hit}
      >
        <View
          style={[
            styles.dot,
            { width: radius * 2, height: radius * 2 },
            closes && styles.closes,
            selected && styles.selected,
          ]}
        />
      </Pressable>
    </View>
  );
}

/** A saved stand on the editor's map: a tap opens it to move or rename. */
export function StandMarker(props: {
  id: string;
  name: string;
  type: StandType;
  at: LatLon;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Marker id={`stand-${props.id}`} lngLat={lonLat(props.at)} anchor="center">
      <Pressable
        testID="edit-stand"
        accessibilityRole="button"
        accessibilityLabel={editCopy.standMarker(props.name)}
        onPress={props.onPress}
        style={styles.hit}
      >
        <StandSquare type={props.type} size={mapChrome.labels.marker} />
      </Pressable>
    </Marker>
  );
}

/** The stand being placed: its square in the selected outline, dragged to move it. */
export function StandHandle(props: {
  name: string;
  type: StandType;
  at: LatLon;
  frame: MapFrame | null;
  onMove: (to: LatLon) => void;
}) {
  const styles = useStyles();
  const drag = useMapDrag(props.at, props.frame, (to) => props.onMove(to));
  return (
    <Marker id="stand-draft" lngLat={lonLat(props.at)} anchor="center">
      <View
        {...drag}
        testID="stand-draft"
        accessible
        accessibilityLabel={editCopy.standHandle(props.name)}
        style={[styles.hit, styles.selectedStand]}
      >
        <StandSquare type={props.type} />
      </View>
    </Marker>
  );
}

const useStyles = makeStyles((theme) => ({
  hit: {
    width: sizes.minTapTarget,
    height: sizes.minTapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A corner as the web draws it: the plate's colour inside an ink ring; the selected one orange.
  dot: {
    borderRadius: radii.full,
    backgroundColor: theme.colors.plate,
    borderColor: theme.colors.text,
    borderWidth: sizes.selectedBorder,
  },
  closes: { borderWidth: sizes.selectedBorder * 2 },
  selected: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accentBorder },
  selectedStand: {
    borderRadius: radii.md,
    borderWidth: sizes.selectedBorder,
    borderColor: theme.colors.accent,
  },
}));
