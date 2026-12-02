import type { LatLon } from '@huntclub/mesh';
import { TAP_SLOP } from '@huntclub/shared';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, type GestureResponderHandlers } from 'react-native';

import { groundPoint, screenPoint, type CameraView } from '../../map/geo';

/** The map as the editor last saw it: where it looks, and its size in points. */
export type MapFrame = { view: CameraView; size: { width: number; height: number } };

/**
 * Where a press that started on `from` and moved `dx`, `dy` points lands on the ground: pure,
 * from the map's last view (the map holds still under a drag, which the handle takes).
 */
export function draggedTo(from: LatLon, dx: number, dy: number, frame: MapFrame): LatLon {
  const start = screenPoint(from, frame.view, frame.size);
  return groundPoint({ x: start.x + dx, y: start.y + dy }, frame.view, frame.size);
}

/**
 * Drag handlers for something placed on the map (a corner, a stand): a press that moves
 * TAP_SLOP points or more (the web's rule too) becomes a drag that the map never takes over,
 * and each move reports where on the ground it is now, `first` on the drag's first move (so
 * Undo records once per drag). A press that stays put is left to the handle's own tap.
 */
export function useMapDrag(
  at: LatLon,
  frame: MapFrame | null,
  onMove: (to: LatLon, first: boolean) => void,
): GestureResponderHandlers {
  // The responder is made once; it reads the latest place, map and callback from these refs.
  const latest = useRef({ at, frame, onMove });
  useEffect(() => {
    latest.current = { at, frame, onMove };
  }, [at, frame, onMove]);
  const drag = useRef<{ from: LatLon; frame: MapFrame; moved: boolean } | null>(null);
  // eslint-disable-next-line react-hooks/refs -- the handlers read refs during gestures, never during render
  const [handlers] = useState(() => {
    const moved = (dx: number, dy: number) => Math.hypot(dx, dy) >= TAP_SLOP;
    const ready = () => latest.current.frame !== null;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => moved(g.dx, g.dy) && ready(),
      onMoveShouldSetPanResponderCapture: (_, g) => moved(g.dx, g.dy) && ready(),
      onPanResponderGrant: () => {
        const { at: from, frame: now } = latest.current;
        drag.current = now ? { from, frame: now, moved: false } : null;
      },
      onPanResponderMove: (_, g) => {
        const d = drag.current;
        if (!d) return;
        latest.current.onMove(draggedTo(d.from, g.dx, g.dy, d.frame), !d.moved);
        d.moved = true;
      },
      onPanResponderRelease: () => (drag.current = null),
      onPanResponderTerminate: () => (drag.current = null),
      // Once dragging, the map's pan never takes the finger away.
      onPanResponderTerminationRequest: () => false,
    }).panHandlers;
  });
  return handlers;
}
