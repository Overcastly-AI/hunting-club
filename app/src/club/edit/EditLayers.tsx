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
  STAND_HOLD_MS,
  STAND_MOVE,
  type DrawAction,
  type DrawState,
  type DrawSubject,
  type StandType,
} from '@huntclub/shared';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { Move } from 'lucide-react-native';
import { useMemo, useRef } from 'react';
import { Pressable, View, type AccessibilityActionEvent } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { useClubMarkPicture } from '../../map/mapStyleTheme';
import { makeUiStyles, sizes, useUiTheme } from '../../theme';
import { editCopy } from './copy';
import { useMapDrag, type MapFrame } from './useMapDrag';

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/**
 * The shape being drawn: closed, it is the property line; open, a dashed line through its
 * corners (mapChrome.draw.line, as on the web).
 */
export function DrawnShape({ state, onLight }: { state: DrawState; onLight: boolean }) {
  const picture = useClubMarkPicture();
  const open = useMemo<GeoJSON.Feature>(
    () => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: state.corners },
    }),
    [state.corners],
  );
  if (state.closed) {
    return <PropertyLineLayer id="drawn-line" shapes={[drawnPolygon(state)]} />;
  }
  if (state.corners.length < 2) return null;
  return (
    <GeoJSONSource id="drawn-open" data={open}>
      <Layer
        id="drawn-open-line"
        type="line"
        paint={{
          'line-color': picture.line.stroke,
          'line-width': mapChrome.draw.line.width,
          'line-dasharray': [...mapChrome.draw.line.dash],
        }}
      />
    </GeoJSONSource>
  );
}

/**
 * Each corner of the shape being drawn: a dot (mapChrome.draw, as on the web) in a 48 px square.
 * A tap selects it, or on the first corner closes the shape (the shared cornerTap); a drag
 * moves it, one Undo step per drag. The selected corner is the orange one.
 *
 * The dots are drawn by the map itself (`CornerDots`, a circle layer), from the same corners and
 * in the same projection as the line through them and the cross, so a corner added at the cross
 * sits exactly on it on iOS and Android (owner, 2026-12-08: on iOS a dot drawn as a marker view
 * sat about 6 pt off its point). The markers are only the dots' 48 px tap targets and names.
 */
export function CornerHandles({
  label,
  ...props
}: {
  state: DrawState;
  frame: MapFrame | null;
  dispatch: (action: DrawAction) => void;
  /**
   * What the corners belong to (DRAW_SUBJECTS: "Property line corners", "Zone corners"), spoken
   * after each corner's own name, as the web names their group.
   */
  label: string;
}) {
  return (
    <>
      <CornerDots state={props.state} />
      {props.state.corners.map(([lon, lat], index) => (
        <Marker key={index} id={`corner-${index}`} lngLat={[lon, lat]} anchor="center">
          <CornerHandle {...props} group={label} index={index} at={{ lat, lon }} />
        </Marker>
      ))}
    </>
  );
}

/** The corners' dots as map features: which is selected and which closes the shape. */
export function cornerDotFeatures(state: DrawState): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: state.corners.map((corner, index) => ({
      type: 'Feature',
      properties: { selected: state.selected === index, closes: closesShape(state, index) },
      geometry: { type: 'Point', coordinates: corner },
    })),
  };
}

/**
 * The dots, as the map draws them: the plate's colour inside an ink ring (twice as heavy on the
 * corner that closes the shape, which is larger), the selected one orange. Their outer size is
 * the corner's (mapChrome.draw.corner or .closes, a radius), as the web draws it.
 */
function CornerDots({ state }: { state: DrawState }) {
  const ui = useUiTheme();
  const data = useMemo(() => cornerDotFeatures(state), [state]);
  const ring = UI_RING.width;
  return (
    <GeoJSONSource id="corner-dots" data={data}>
      <Layer
        id="corner-dots"
        type="circle"
        paint={{
          'circle-radius': [
            'case',
            ['get', 'closes'],
            mapChrome.draw.closes - 2 * ring,
            mapChrome.draw.corner - ring,
          ],
          'circle-stroke-width': ['case', ['get', 'closes'], 2 * ring, ring],
          'circle-color': ['case', ['get', 'selected'], ui.colors.primary, ui.colors.card],
          'circle-stroke-color': [
            'case',
            ['get', 'selected'],
            ui.colors['primary-edge'],
            ui.colors.foreground,
          ],
          'circle-pitch-alignment': 'map',
        }}
      />
    </GeoJSONSource>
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
      />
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

/**
 * Picking a saved stand up to move it (club admins at rest; the shared standMove.ts): a hold
 * (STAND_HOLD_MS) picks it up, then a drag carries it and letting go puts it down; a stand
 * already picked up (the menu's Move) drags at once. A screen reader's hold action opens the menu.
 */
export interface StandHold {
  /** Picked up: drawn lifted, and a drag carries it without a hold. */
  lifted: boolean;
  frame: MapFrame | null;
  /** Held long enough: picked up where it is. */
  onLift: () => void;
  /** Carried to `to`. */
  onCarry: (to: LatLon) => void;
  /**
   * Let go (after a hold, or a drag, with where it was last dragged to): where it goes, or its
   * menu (the shared dropStand).
   */
  onLetGo: (to: LatLon | null) => void;
  /** Move, edit or delete, as a screen reader's action. */
  onMenu: () => void;
}

/**
 * A saved stand on the editor's map: a tap opens it to move or rename. With `hold`, a hold picks
 * it up to move (StandHold), with the selected ring and a little larger while it is in hand.
 */
export function StandMarker(props: {
  id: string;
  name: string;
  type: StandType;
  at: LatLon;
  onPress: () => void;
  hold?: StandHold | undefined;
}) {
  const styles = useStyles();
  const { hold } = props;
  // Set at once (not on the next render): the finger can move before React draws the lift.
  const held = useRef(false);
  const dragging = useRef(false);
  const letGo = (to: LatLon | null) => {
    held.current = false;
    dragging.current = false;
    hold?.onLetGo(to);
  };
  const drag = useMapDrag(props.at, hold?.frame ?? null, (to) => hold?.onCarry(to), {
    enabled: () => held.current || !!hold?.lifted,
    onStart: () => (dragging.current = true),
    onEnd: letGo,
  });
  const lifted = !!hold?.lifted;
  return (
    <Marker id={`stand-${props.id}`} lngLat={lonLat(props.at)} anchor="center">
      <View {...(hold ? drag : {})}>
        <Pressable
          testID="edit-stand"
          accessibilityRole="button"
          accessibilityLabel={editCopy.standMarker(props.name)}
          {...(hold
            ? {
                accessibilityActions: [
                  { name: 'activate' },
                  { name: 'longpress', label: STAND_MOVE.menuAction },
                ],
                onAccessibilityAction: (e: AccessibilityActionEvent) =>
                  e.nativeEvent.actionName === 'longpress' ? hold.onMenu() : props.onPress(),
                delayLongPress: STAND_HOLD_MS,
                onLongPress: () => {
                  if (lifted) return;
                  held.current = true;
                  hold.onLift();
                },
                // Let go without a drag (a drag lets go in its own onEnd).
                onPressOut: () => {
                  if (held.current && !dragging.current) letGo(null);
                },
              }
            : {})}
          onPress={() => (lifted ? undefined : props.onPress())}
          style={styles.hit}
        >
          <View style={lifted && styles.lifted}>
            <StandSquare type={props.type} size={mapChrome.labels.marker} selected={lifted} />
          </View>
        </Pressable>
      </View>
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
  // A stand in hand: larger, over the map (its ring is StandSquare's selected one).
  lifted: { transform: [{ scale: mapChrome.markers.lifted.scale }] },
  selectedStand: {
    borderRadius: ui.radius.md,
    borderWidth: UI_RING.width,
    borderColor: ui.colors.primary,
  },
}));
