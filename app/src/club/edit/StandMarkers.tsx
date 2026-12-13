import { mapChrome, UI_RING } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import { STAND_HOLD_MS, STAND_MOVE, type StandType } from '@huntclub/shared';
import { Marker } from '@maplibre/maplibre-react-native';
import { useRef } from 'react';
import { Pressable, View, type AccessibilityActionEvent } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { lonLat } from '../../map/geo';
import { makeUiStyles } from '../../theme';
import { TAP_TARGET_BOX } from '../../ui/hit';
import { editCopy } from './copy';
import { useMapDrag, type MapFrame } from './useMapDrag';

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
 * A saved stand's hold (StandHold) as its marker's drag and press props: a hold picks it up, a
 * drag carries it, letting go puts it down; a screen reader's hold action opens its menu. None
 * without `hold`.
 */
function useStandHold(at: LatLon, hold: StandHold | undefined, onPress: () => void) {
  // Set at once (not on the next render): the finger can move before React draws the lift.
  const held = useRef(false);
  const dragging = useRef(false);
  const letGo = (to: LatLon | null) => {
    held.current = false;
    dragging.current = false;
    hold?.onLetGo(to);
  };
  const drag = useMapDrag(at, hold?.frame ?? null, (to) => hold?.onCarry(to), {
    enabled: () => held.current || !!hold?.lifted,
    onStart: () => (dragging.current = true),
    onEnd: letGo,
  });
  const lifted = !!hold?.lifted;
  const pressProps = hold
    ? {
        accessibilityActions: [
          { name: 'activate' },
          { name: 'longpress', label: STAND_MOVE.menuAction },
        ],
        onAccessibilityAction: (e: AccessibilityActionEvent) =>
          e.nativeEvent.actionName === 'longpress' ? hold.onMenu() : onPress(),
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
    : {};
  return { drag: hold ? drag : {}, pressProps, lifted };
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
  const { drag, pressProps, lifted } = useStandHold(props.at, props.hold, props.onPress);
  return (
    <Marker id={`stand-${props.id}`} lngLat={lonLat(props.at)} anchor="center">
      <View {...drag}>
        <Pressable
          testID="edit-stand"
          accessibilityRole="button"
          accessibilityLabel={editCopy.standMarker(props.name)}
          {...pressProps}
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
  hit: TAP_TARGET_BOX,
  // A stand in hand: larger, over the map (its ring is StandSquare's selected one).
  lifted: { transform: [{ scale: mapChrome.markers.lifted.scale }] },
  selectedStand: {
    borderRadius: ui.radius.md,
    borderWidth: UI_RING.width,
    borderColor: ui.colors.primary,
  },
}));
