import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect, useRef } from 'react';
import { mapPoint, WHEEL_ZOOM_PER_PX } from './clubMapLayout';
import {
  fingerHandlers,
  groundKeys,
  groundPointer,
  type GestureContext,
  type GestureRefs,
} from './mapGestures';
import { zoomView, type Pinch, type View } from './plan';

/**
 * The flat map's gestures (mapGestures.ts) wired to the map: the ground's pointer and keys, the
 * fingers followed on the map's whole box (its capture phase), and the wheel on the ground
 * (`surface`), which zooms around the pointer; React's wheel listener is passive, so this one is
 * not, and it is off while tilted (MapLibre takes the gestures then).
 */
export function useMapGestures(c: GestureContext, tilted: boolean) {
  const refs: GestureRefs = {
    drag: useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null),
    lastTap: useRef<{ at: [number, number]; time: number } | null>(null),
    fingers: useRef(new Map<number, [number, number]>()),
    pinch: useRef<{ from: Pinch; start: View } | null>(null),
    pinched: useRef(false),
  };
  const surface = useRef<HTMLDivElement>(null);
  const latest = useLatest(c);
  useEffect(() => {
    const element = surface.current;
    if (!c.interactive || tilted || !element) return;
    const onWheel = (e: WheelEvent) => {
      const { projection: p, size, frame, moved, move } = latest.current;
      if (!p) return;
      e.preventDefault();
      const delta = Math.max(-1, Math.min(1, -e.deltaY * WHEEL_ZOOM_PER_PX));
      moved();
      // `move` closes the stand picker too.
      move(zoomView(p.view, delta, size.width, size.height, mapPoint(frame(), e)));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [c.interactive, tilted, latest]);
  return {
    surface,
    ground: { ...groundPointer(c, refs), onKeyDown: groundKeys(c) },
    fingers: fingerHandlers(c, refs),
    cancelDrag: () => (refs.drag.current = null),
    pinching: () => refs.pinched.current,
  };
}
