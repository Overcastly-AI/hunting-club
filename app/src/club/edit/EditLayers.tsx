import { mapChrome, UI_RING } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  closesShape,
  cornerLabel,
  cornerTap,
  drawnPolygon,
  shapeCentre,
  shapeHandleLabel,
  showsShapeHandle,
  type DrawAction,
  type DrawState,
  type DrawSubject,
  type StandType,
} from '@huntclub/shared';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { Move } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { boundary as line, makeUiStyles, sizes, useUiTheme } from '../../theme';
import { editCopy } from './copy';
import { useMapDrag, type MapFrame } from './useMapDrag';

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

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
export function CornerHandles({
  label,
  ...props
}: {
  state: DrawState;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
  /**
   * What the corners belong to (DRAW_SUBJECTS: "Property line corners", "Area corners"), spoken
   * after each corner's own name, as the web names their group.
   */
  label: string;
}) {
  return (
    <>
      {props.state.corners.map(([lon, lat], index) => (
        <Marker key={index} id={`corner-${index}`} lngLat={[lon, lat]} anchor="center">
          <CornerHandle {...props} group={label} index={index} at={{ lat, lon }} />
        </Marker>
      ))}
    </>
  );
}

function CornerHandle({
  state,
  frame,
  dispatch,
  group,
  index,
  at,
}: {
  group: string;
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
        accessibilityHint={group}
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

/**
 * A closed shape's move handle, at its middle (the web's too): a drag moves every corner with it,
 * one Undo step per drag. Far away (another farm), Move shape to the cross does it instead.
 */
export function ShapeHandle({
  state,
  frame,
  dispatch,
  subject,
}: {
  state: DrawState;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
  subject: DrawSubject;
}) {
  const middle = showsShapeHandle(state) ? shapeCentre(state.corners) : null;
  if (!middle) return null;
  const [lon, lat] = middle;
  return (
    <Marker id="shape-handle" lngLat={middle} anchor="center">
      <ShapeHandleDrag
        at={{ lat, lon }}
        frame={frame}
        dispatch={dispatch}
        label={shapeHandleLabel(subject)}
      />
    </Marker>
  );
}

function ShapeHandleDrag(props: {
  at: LatLon;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
  label: string;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const drag = useMapDrag(props.at, props.frame, (to, first) =>
    props.dispatch({ type: 'moveShape', to: lonLat(to), record: first }),
  );
  return (
    <View
      {...drag}
      testID="shape-handle"
      accessible
      accessibilityLabel={props.label}
      style={styles.hit}
    >
      <View style={styles.handle}>
        <Move size={mapChrome.draw.handle.icon} color={ui.colors.foreground} />
      </View>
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

const useStyles = makeUiStyles((ui) => ({
  hit: {
    width: sizes.minTapTarget,
    height: sizes.minTapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A corner as the web draws it: the plate's colour inside an ink ring; the selected one orange.
  dot: {
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.card,
    borderColor: ui.colors.foreground,
    borderWidth: UI_RING.width,
  },
  closes: { borderWidth: UI_RING.width * 2 },
  // The whole shape's handle: a corner's plate and ring, a marker's size, the move arrows in ink.
  handle: {
    width: mapChrome.draw.handle.size,
    height: mapChrome.draw.handle.size,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.card,
    borderColor: ui.colors.foreground,
    borderWidth: UI_RING.width,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: { backgroundColor: ui.colors.primary, borderColor: ui.colors['primary-edge'] },
  selectedStand: {
    borderRadius: ui.radius.md,
    borderWidth: UI_RING.width,
    borderColor: ui.colors.primary,
  },
}));
