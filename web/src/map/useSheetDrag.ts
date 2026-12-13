// The map sheet's moves (MapSheet): its handle zone dragged by mouse, touch or pen, settling on
// the nearest detent or, flicked, on the next one its way (snapDetent); and where its body
// scrolls once it has moved (SheetReveal).
import { snapDetent, type SheetDetent } from '@huntclub/design';
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/**
 * Where the body scrolls once the sheet has moved: `to` (a section, brought to the top and
 * focused) or, with none, the top. A new `key` asks again.
 */
export interface SheetReveal {
  key: number;
  to: (() => HTMLElement | null) | null;
}

/** Scrolls the sheet's body as `reveal` asks, once per its key. */
export function useSheetReveal(
  body: RefObject<HTMLDivElement | null>,
  reveal: SheetReveal | null | undefined,
) {
  useLayoutEffect(() => {
    const scroller = body.current;
    if (!reveal || !scroller) return;
    const to = reveal.to?.();
    // Only the body scrolls (never the page or the map): `to`'s top to the body's top.
    scroller.scrollTop = to
      ? scroller.scrollTop + to.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      : 0;
    to?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scrolls once per reveal key, not on every render that passes a new reveal object
  }, [reveal?.key]);
}

interface Drag {
  y: number;
  from: number;
  last: { y: number; t: number };
  velocity: number;
}

/** The sheet's height with the pointer at `y`, kept between its peek and its full. */
const dragHeight = (heights: Record<SheetDetent, number>, d: Drag, y: number) =>
  Math.max(heights.peek, Math.min(heights.full, d.from + d.y - y));

/** Notes the pointer at `y` at time `t`, and its speed since the last move (px per ms). */
function track(d: Drag, y: number, t: number) {
  const dt = t - d.last.t;
  if (dt > 0) d.velocity = (y - d.last.y) / dt;
  d.last = { y, t };
}

interface SheetDragOptions {
  sheet: RefObject<HTMLElement | null>;
  heights: Record<SheetDetent, number>;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  /** Moves the map's chrome clear of the sheet, `px` tall. */
  lift: (px: number) => void;
}

/**
 * The handle zone's pointer handlers and whether it is being dragged. While dragging the live
 * height goes to the sheet (`--sheet-drag`) and the map's chrome follows it (`lift`); on release
 * a tap raises a peeking sheet, a drag settles on a detent (`onDetent`).
 */
export function useSheetDrag(options: SheetDragOptions) {
  const { sheet, heights, detent, lift } = options;
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  const height = (d: Drag, y: number) => dragHeight(heights, d, y);
  const stop = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    return d;
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button, a, input, select, textarea'))
      return;
    const y = e.clientY;
    drag.current = { y, from: heights[detent], last: { y, t: e.timeStamp }, velocity: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    track(d, e.clientY, e.timeStamp);
    setDragging(true);
    // The live height goes straight to the element (CSSOM, which the strict CSP allows).
    const now = height(d, e.clientY);
    sheet.current?.style.setProperty('--sheet-drag', `${now}px`);
    lift(now);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = stop();
    if (!d) return;
    lift(heights[detent]);
    // A tap on the handle zone (no drag) raises a peeking sheet.
    if (Math.abs(e.clientY - d.y) < 4) {
      if (detent === 'peek') options.onDetent('half');
      return;
    }
    options.onDetent(snapDetent(heights, detent, height(d, e.clientY), d.velocity));
  };
  const onPointerCancel = () => {
    stop();
    lift(heights[detent]);
  };
  // While dragging, the chrome that rides the sheet follows it with no easing (`data-sheet-dragging`).
  useLayoutEffect(() => {
    sheet.current?.parentElement?.toggleAttribute('data-sheet-dragging', dragging);
  }, [dragging, sheet]);
  const handlers = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
  return { dragging, handlers };
}
