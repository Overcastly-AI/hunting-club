// The flat map's own gestures (ClubMap): a drag pans it, a tap goes to `onMapClick`, a double tap
// zooms in, two fingers pinch it and the arrow and plus/minus keys move it. Each takes what it
// needs as a GestureContext, so useMapGestures is only their wiring.
import { TAP_SLOP } from '@huntclub/shared';
import { type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { type Size } from '../components/useElementSize';
import { GESTURES, KEY_PAN_PX, mapPoint } from './clubMapLayout';
import { panView, pinchView, zoomView, type Pinch, type Projection, type View } from './plan';
import { slot } from './slots';

export interface GestureContext {
  interactive: boolean;
  onMapClick: ((at: [number, number]) => void) | undefined;
  projection: Projection | null;
  size: Size;
  frame: () => DOMRect | undefined;
  move: (view: View) => void;
  /** The chrome fades while the map moves (`moved`) and comes back when it is still. */
  moved: () => void;
  still: () => void;
  /** A touch on the map closes Layers, the stand picker and a stand's menu. */
  closeLayers: () => void;
  closePicker: () => void;
  closeMenu: () => void;
}

/** What a gesture remembers between its pointer events. */
export interface GestureRefs {
  drag: RefObject<{ x: number; y: number; from: View; moved: boolean } | null>;
  /** The last tap on the ground, for a double tap (where, and when). */
  lastTap: RefObject<{ at: [number, number]; time: number } | null>;
  /** Every finger down on the map's layers, where it is now. */
  fingers: RefObject<Map<number, [number, number]>>;
  pinch: RefObject<{ from: Pinch; start: View } | null>;
  /** This gesture pinched: until every finger is up and a new one lands, nothing is tapped. */
  pinched: RefObject<boolean>;
}

/** The ground's pointer: a drag pans the map, a tap goes to onMapClick or is a double tap's. */
export function groundPointer(c: GestureContext, r: GestureRefs) {
  const { projection, interactive } = c;
  return {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (!projection || (!interactive && !c.onMapClick)) return;
      if (e.button !== 0 || r.pinch.current) return;
      c.closeLayers();
      c.closePicker();
      c.closeMenu();
      r.drag.current = { x: e.clientX, y: e.clientY, from: projection.view, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = r.drag.current;
      if (!d || !interactive) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
      d.moved = true;
      c.moved();
      c.move(panView(d.from, dx, dy));
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => groundTap(c, r, e),
  };
}

/** A pointer lifted from the ground: a tap, unless it dragged. */
function groundTap(c: GestureContext, r: GestureRefs, e: PointerEvent<HTMLDivElement>) {
  const { projection, interactive } = c;
  const d = r.drag.current;
  r.drag.current = null;
  if (!d || d.moved || !projection) return;
  const at = mapPoint(c.frame(), e);
  if (c.onMapClick) {
    c.still();
    return c.onMapClick(projection.unproject(...at));
  }
  // A double tap zooms in a level about it (not while taps draw: two taps are two corners).
  const last = r.lastTap.current;
  const double =
    interactive &&
    last !== null &&
    e.timeStamp - last.time <= GESTURES.doubleTapMs &&
    Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) <= GESTURES.doubleTapSlop;
  r.lastTap.current = double ? null : { at, time: e.timeStamp };
  if (!double) return c.still();
  c.moved();
  c.move(zoomView(projection.view, 1, c.size.width, c.size.height, at));
}

/** The arrow keys pan the map (ten times as far with Shift); plus and minus zoom it. */
export function groundKeys(c: GestureContext) {
  return (e: KeyboardEvent) => {
    const { projection } = c;
    if (!projection) return;
    const { width, height } = c.size;
    const step = e.shiftKey ? KEY_PAN_PX * 10 : KEY_PAN_PX;
    const pans: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const pan = pans[e.key];
    if (pan) c.move(panView(projection.view, ...pan));
    else if (e.key === '+' || e.key === '=') c.move(zoomView(projection.view, 1, width, height));
    else if (e.key === '-' || e.key === '_') c.move(zoomView(projection.view, -1, width, height));
    else return;
    c.moved();
    e.preventDefault(); // arrows would scroll the page
  };
}

/**
 * Pinch: every finger down on the map's layers (the ground, a stand, a corner) is followed
 * here, before the layer under it sees it, so a pinch works wherever it starts. While two are
 * down the map zooms about their midpoint, and nothing under them is dragged or tapped.
 */
export function fingerHandlers(c: GestureContext, r: GestureRefs) {
  const twoFingers = (): Pinch => {
    const [a, b] = [...r.fingers.current.values()];
    return [a!, b!];
  };
  const onFingerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!r.fingers.current.delete(e.pointerId)) return;
    r.pinch.current = null;
    if (r.pinched.current) e.stopPropagation(); // lifting from a pinch taps nothing
  };
  return {
    onPointerDownCapture: (e: PointerEvent<HTMLDivElement>) => {
      if (r.fingers.current.size === 0) r.pinched.current = false;
      if (!c.interactive || !c.projection || e.pointerType === 'mouse') return;
      // The chrome takes its own taps; the picture and the layers over it are the map's.
      if (!(e.target as Element).closest(`${slot('ground')}, ${slot('layer')}`)) return;
      r.fingers.current.set(e.pointerId, mapPoint(c.frame(), e));
      if (r.fingers.current.size !== 2) return;
      r.pinch.current = { from: twoFingers(), start: c.projection.view };
      r.pinched.current = true;
      r.drag.current = null;
      r.lastTap.current = null;
      c.closeLayers();
      e.stopPropagation(); // the second finger selects nothing
    },
    onPointerMoveCapture: (e: PointerEvent<HTMLDivElement>) => {
      if (!r.fingers.current.has(e.pointerId)) return;
      r.fingers.current.set(e.pointerId, mapPoint(c.frame(), e));
      const p = r.pinch.current;
      if (!p) return;
      e.stopPropagation(); // a pinching finger drags no corner or stand
      c.moved();
      c.move(pinchView(p.start, c.size.width, c.size.height, p.from, twoFingers()));
    },
    onPointerUpCapture: onFingerUp,
    onPointerCancelCapture: onFingerUp,
  };
}
