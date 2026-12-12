// Whether a pointer's hover is a real hover, for what opens on hover (a tooltip).
import { HOVER_POINTER_MEDIA } from '@huntclub/design/ui';

/**
 * How long after a touch a mouse event is the browser's compatibility event for that touch, not a
 * mouse (WebKit sends `mouseover` and `mousemove` after a tap).
 */
const COMPAT_MOUSE_MS = 1000;

interface PointerState {
  /** The last pointer used was a finger; only a real mouse press or move clears it. */
  touched: boolean;
  /** When the last touch was (event time stamp). */
  touchedAt: number;
  /** A finger was the last input (no key pressed, no real mouse press since). */
  lastTouch: boolean;
}

const states = new WeakMap<Document, PointerState>();

/**
 * Starts tracking touches on `doc` (once per document; listeners are passive and stay). WebKit
 * (Safari, every iPhone browser) keeps a "hover" where a finger last lifted, and when the page
 * under that spot changes (a sheet closing over a button) it sends that button a mouse
 * `pointermove`; UAT 2026-12-06, iPhone 15 and SE: the "Layers" tooltip opened after a tap on
 * the Layers sheet's Close and stayed. After a touch, only a real mouse (a press, or a move that
 * moves) makes hover count again.
 */
export function trackTouch(doc: Document): void {
  if (states.has(doc)) return;
  const state: PointerState = { touched: false, touchedAt: -Infinity, lastTouch: false };
  states.set(doc, state);
  const touch = (e: Event) => {
    state.touched = true;
    state.lastTouch = true;
    state.touchedAt = e.timeStamp;
  };
  const opts = { capture: true, passive: true } as const;
  doc.addEventListener('keydown', () => (state.lastTouch = false), opts);
  doc.addEventListener('touchstart', touch, opts);
  doc.addEventListener('touchend', touch, opts);
  doc.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') touch(e);
      else if (isRealMouse(e, state)) state.touched = state.lastTouch = false;
    },
    opts,
  );
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (e.movementX === 0 && e.movementY === 0) return; // a "move" made by a layout change
      if (isRealMouse(e, state)) state.touched = false;
    },
    opts,
  );
}

function isRealMouse(e: PointerEvent, state: PointerState): boolean {
  return e.pointerType === 'mouse' && e.timeStamp - state.touchedAt > COMPAT_MOUSE_MS;
}

/** Whether the primary pointer hovers (`HOVER_POINTER_MEDIA`); false where it cannot be asked. */
function pointerHovers(view: Window | null): boolean {
  return typeof view?.matchMedia === 'function' && view.matchMedia(HOVER_POINTER_MEDIA).matches;
}

/**
 * Whether a pointer event may open something on hover: a mouse (never a finger or a pen), on a
 * device whose primary pointer hovers, with no touch since the mouse last really moved or pressed.
 */
export function hoverOpens(event: { pointerType: string; currentTarget: EventTarget }): boolean {
  if (event.pointerType !== 'mouse') return false;
  const doc = (event.currentTarget as Node).ownerDocument;
  if (!doc || !pointerHovers(doc.defaultView)) return false;
  return !states.get(doc)?.touched;
}

/**
 * Whether focus on `element` may open something on focus (a tooltip): not while a finger was the
 * last input. Focus a script gives after a tap (a sheet closing gives focus back to its button,
 * and WebKit's own <dialog> close restores it too, shown as `:focus-visible`) is never the
 * keyboard's (UAT 2026-12-06, iPhone in WebKit: the "Layers" tooltip opened on Close and stayed).
 * A key pressed, or a real mouse press, counts again.
 */
export function focusOpens(element: Element): boolean {
  const doc = element.ownerDocument;
  return !states.get(doc)?.lastTouch;
}
