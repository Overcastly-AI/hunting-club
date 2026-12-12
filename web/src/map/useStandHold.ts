import {
  pressEnd,
  pressHeld,
  pressLifted,
  pressMoved,
  pressStart,
  STAND_HOLD_MS,
  type StandPress,
} from '@huntclub/shared';
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { type Projection } from './plan';
import { type PlanStand, type StandHold } from './mapTypes';
import { mapPoint } from './clubMapLayout';

/** A press under way: its steps (the shared standMove.ts) and its hold timer. */
interface Held {
  press: { current: { press: StandPress; timer: ReturnType<typeof setTimeout> } | null };
  /** The click that follows was the hold's (a pick-up or the menu), not a tap. */
  heldClick: { current: boolean };
  stop: () => void;
  /** Where a pointer is on the ground, [lon, lat]. */
  ground: (e: PointerEvent) => [number, number];
  pinching: () => boolean;
}

/** A stand's pointer handlers for `h` (useStandHold). */
function pressHandlers(held: Held, stand: PlanStand, h: StandHold) {
  const { press, heldClick, stop, ground, pinching } = held;
  return {
    onPointerDown: (e: PointerEvent<SVGGElement>) => {
      if (e.button !== 0 || pinching()) return;
      stop();
      heldClick.current = false;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const timer = setTimeout(() => {
        const p = press.current;
        if (!p || pinching()) return stop();
        p.press = pressHeld(p.press);
        if (pressLifted(p.press)) h.onLift(stand);
      }, STAND_HOLD_MS);
      press.current = { press: pressStart([e.clientX, e.clientY]), timer };
    },
    onPointerMove: (e: PointerEvent<SVGGElement>) => {
      const p = press.current;
      if (!p) return;
      p.press = pressMoved(p.press, [e.clientX, e.clientY]);
      if (p.press.phase === 'panning') clearTimeout(p.timer);
      if (p.press.phase === 'dragging') h.onCarry(ground(e));
    },
    onPointerUp: (e: PointerEvent<SVGGElement>) => {
      const p = press.current;
      stop();
      if (!p || pinching()) return;
      const end = pressEnd(p.press);
      if (end !== 'drop' && end !== 'menu') return;
      heldClick.current = true;
      h.onLetGo(end === 'drop' ? ground(e) : null);
    },
    onPointerCancel: () => {
      const p = press.current;
      stop();
      if (pressLifted(p?.press ?? null)) h.onCancel();
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault(); // the browser's own menu
      // A phone's browser calls a long touch a context menu too: the hold has it already.
      if (press.current) return;
      h.onMenu(stand);
    },
  };
}

/**
 * A press on a stand (the shared standMove.ts steps) for `hold`: its hold timer picks the stand
 * up, a drag carries it, letting go puts it down or opens its menu, and a right-click opens the
 * menu. `tookClick` says whether the click that follows was the hold's (a pick-up or the menu),
 * not a tap.
 */
export function useStandHold(props: {
  projection: Projection;
  box: () => DOMRect | undefined;
  pinching: () => boolean;
}) {
  const press = useRef<{ press: StandPress; timer: ReturnType<typeof setTimeout> } | null>(null);
  const heldClick = useRef(false);
  useEffect(() => () => clearTimeout(press.current?.timer), []);
  const ground = (e: PointerEvent) => props.projection.unproject(...mapPoint(props.box(), e));
  const stop = () => {
    clearTimeout(press.current?.timer);
    press.current = null;
  };
  const held: Held = { press, heldClick, stop, ground, pinching: props.pinching };
  const on = (stand: PlanStand, h: StandHold) => pressHandlers(held, stand, h);
  const tookClick = () => {
    if (!heldClick.current) return false;
    heldClick.current = false;
    return true;
  };
  return { on, tookClick };
}
