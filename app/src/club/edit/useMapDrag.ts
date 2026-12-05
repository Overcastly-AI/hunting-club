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

/** What else a drag tells its handle (a stand picked up to move: StandMarker). */
export interface MapDragOptions {
  /** Whether a move may become a drag now (read when the finger moves; default: always). */
  enabled?: () => boolean;
  /** The drag took the finger (before the press under it is cancelled). */
  onStart?: () => void;
  /** The finger let go after a drag: where it was last dragged to (null: it never moved). */
  onEnd?: (to: LatLon | null) => void;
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
  options: MapDragOptions = {},
): GestureResponderHandlers {
  // The responder is made once; it reads the latest place, map and callbacks from these refs.
  const latest = useRef({ at, frame, onMove, options });
  useEffect(() => {
    latest.current = { at, frame, onMove, options };
  }, [at, frame, onMove, options]);
  const drag = useRef<{ from: LatLon; frame: MapFrame; to: LatLon | null } | null>(null);
  // eslint-disable-next-line react-hooks/refs -- the handlers read refs during gestures, never during render
  const [handlers] = useState(() => {
    const moved = (dx: number, dy: number) => Math.hypot(dx, dy) >= TAP_SLOP;
    const end = () => {
      const to = drag.current?.to ?? null;
      drag.current = null;
      latest.current.options.onEnd?.(to);
    };
    const ready = () =>
      latest.current.frame !== null && (latest.current.options.enabled?.() ?? true);
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => moved(g.dx, g.dy) && ready(),
      onMoveShouldSetPanResponderCapture: (_, g) => moved(g.dx, g.dy) && ready(),
      onPanResponderGrant: () => {
        const { at: from, frame: now } = latest.current;
        drag.current = now ? { from, frame: now, to: null } : null;
        latest.current.options.onStart?.();
      },
      onPanResponderMove: (_, g) => {
        const d = drag.current;
        if (!d) return;
        const to = draggedTo(d.from, g.dx, g.dy, d.frame);
        latest.current.onMove(to, d.to === null);
        d.to = to;
      },
      onPanResponderRelease: () => end(),
      onPanResponderTerminate: () => end(),
      // Once dragging, the map's pan never takes the finger away.
      onPanResponderTerminationRequest: () => false,
    }).panHandlers;
  });
  return handlers;
}
