// Moving what is drawn on the web map (DrawLayer): a corner by dragging it or with the arrow keys
// (Delete removes it), and the whole shape by its handle at the middle.
import {
  closesShape,
  cornerTap,
  shapeCentre,
  showsShapeHandle,
  TAP_SLOP,
  type DrawAction,
  type DrawState,
} from '@huntclub/shared';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { mapPoint } from './clubMapLayout';
import { type MapFrame } from './mapTypes';

export type DrawDispatch = (action: DrawAction) => void;
type Projection = MapFrame['projection'];

/** Arrow keys move the selected corner this many px (ten times that with Shift). */
export const KEY_MOVE_PX = 4;

/** The arrow keys' moves, px on the screen (ten times as far with Shift). */
export function keyMove(e: KeyboardEvent): [number, number] | undefined {
  const step = e.shiftKey ? KEY_MOVE_PX * 10 : KEY_MOVE_PX;
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  return moves[e.key];
}

/**
 * A key on a corner: the arrows move it, Delete or Backspace removes it, and Enter or Space on
 * the first corner closes the shape; null for any other key.
 */
function cornerKeyAction(
  e: KeyboardEvent,
  state: DrawState,
  index: number,
  [x, y]: [number, number],
  projection: Projection,
): DrawAction | null {
  const by = keyMove(e);
  if (by)
    return { type: 'move', index, to: projection.unproject(x + by[0], y + by[1]), record: true };
  if (e.key === 'Delete' || e.key === 'Backspace') return { type: 'remove', index };
  if ((e.key === 'Enter' || e.key === ' ') && closesShape(state, index))
    return cornerTap(state, index);
  return null;
}

/** The corners on the screen, and their pointer and key handlers (each by the corner's index). */
export function useCornerDrag(frame: MapFrame, state: DrawState, dispatch: DrawDispatch) {
  const { projection } = frame;
  const points = state.corners.map(([lon, lat]) => projection.project(lon, lat));
  const drag = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (index: number) => (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    drag.current = { index, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dispatch({ type: 'select', index });
  };
  const onPointerMove = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP) return;
    const to = projection.unproject(...mapPoint(frame.box(), e));
    // The shape before the drag is kept once, so Undo puts the corner back where it was.
    dispatch({ type: 'move', index: d.index, to, record: !d.moved });
    d.moved = true;
  };
  const onPointerUp = (index: number) => () => {
    const d = drag.current;
    drag.current = null;
    // A tap on the first corner closes the shape (the press already selected it).
    if (d && !d.moved && closesShape(state, index)) dispatch(cornerTap(state, index));
  };
  const onKeyDown = (index: number) => (e: KeyboardEvent) => {
    const action = cornerKeyAction(e, state, index, points[index]!, projection);
    if (!action) return;
    dispatch(action);
    e.preventDefault();
  };
  const onPointerCancel = () => (drag.current = null);
  return { points, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown };
}
export type CornerDrag = ReturnType<typeof useCornerDrag>;

/** The whole shape's handle, at its middle (or null): a drag moves every corner with it. */
export function useShapeHandle(frame: MapFrame, state: DrawState, dispatch: DrawDispatch) {
  const { projection } = frame;
  const middle = showsShapeHandle(state) ? shapeCentre(state.corners) : null;
  const handleAt = middle ? projection.project(...middle) : null;
  const shapeDrag = useRef<{ x: number; y: number; from: [number, number]; moved: boolean } | null>(
    null,
  );
  const moveShapeBy = (from: [number, number], dx: number, dy: number, record: boolean) =>
    dispatch({ type: 'moveShape', to: projection.unproject(from[0] + dx, from[1] + dy), record });
  const onPointerDown = (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || !handleAt) return;
    e.stopPropagation();
    shapeDrag.current = { x: e.clientX, y: e.clientY, from: handleAt, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<SVGGElement>) => {
    const d = shapeDrag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    // The shape before the drag is kept once, so one Undo puts it all back.
    moveShapeBy(d.from, dx, dy, !d.moved);
    d.moved = true;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = keyMove(e);
    if (!by || !handleAt) return;
    e.preventDefault();
    moveShapeBy(handleAt, by[0], by[1], true);
  };
  const onPointerEnd = () => (shapeDrag.current = null);
  return {
    handleAt,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onKeyDown,
    },
  };
}
export type ShapeHandle = ReturnType<typeof useShapeHandle>['handlers'];
