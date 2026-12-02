// The bottom sheet over the map on phones and tablets (docs/DESIGN.md "Map chrome" 4): peek,
// half and full (mapChrome.sheet), dragged by its 48 px handle zone, settling on the nearest
// detent or, flicked, on the next one its way (snapDetent). The peek never hides. The handle's
// button moves it from the keyboard (Enter, or the up and down arrows), and focus moving into
// a peeking sheet raises it, so nothing focused is out of sight. At full its handle zone is just
// the grabber and the collapse button (the app bar already names the club; an editor keeps its
// draw bar there), and it covers the map (the page hides the map's chrome). When it rises the
// page can say where its body scrolls to (`reveal`): a section's heading, or the top. On a phone on its side (SHORT_MEDIA) it is the side sheet instead: docked bottom
// left, beside the open map even at full (mapChrome.sheet.side). Where it sits moves the map's
// chrome clear of it (sheetLayout, as variables on its parent, live while dragging): the footer
// line rides it up (--map-footer-lift) or sits beside it (--map-footer-shift), and the pill moves
// beside a side sheet that reaches it (--map-pill-shift). Mouse, touch and pen drag it alike.
import {
  ICON_SIZE,
  SHEET_DETENTS,
  SHORT_MEDIA,
  SHEET_TOGGLE,
  sheetDetentHeights,
  sheetLayout,
  snapDetent,
  type SheetDetent,
  type SheetLayout,
} from '@huntclub/design';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { cx } from '../components/ui/cx';
import { useMediaQuery } from '../components/useMediaQuery';

/**
 * Where the body scrolls once the sheet has moved: `to` (a section, brought to the top and
 * focused) or, with none, the top. A new `key` asks again.
 */
export interface SheetReveal {
  key: number;
  to: (() => HTMLElement | null) | null;
}

/** The variables the sheet sets on its parent for the map's chrome, in px. */
const chromeShifts = ({ footer, pillShift }: SheetLayout) => ({
  '--map-footer-lift': footer.lift,
  '--map-footer-shift': footer.shift,
  '--map-pill-shift': pillShift,
});
const SHIFTS = Object.keys(chromeShifts(sheetLayout({ width: 0, height: 0 }, 'peek')));

const step = (detent: SheetDetent, by: 1 | -1): SheetDetent => {
  const at = SHEET_DETENTS.indexOf(detent) + by;
  return SHEET_DETENTS[Math.max(0, Math.min(SHEET_DETENTS.length - 1, at))]!;
};

export function MapSheet(props: {
  /** Names the sheet for screen readers. */
  label: string;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  /** The size of the map the sheet rises over, in px. */
  mapWidth: number;
  mapHeight: number;
  /** The one line in the handle zone: a summary, or the draw bar while editing. */
  summary: ReactNode;
  /** Keep the summary at full (the draw bar); else at full only the grabber heads the sheet. */
  fullSummary?: boolean;
  /** Where the body scrolls to after the sheet moves (SheetReveal). */
  reveal?: SheetReveal | null;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = body.current;
    if (!props.reveal || !scroller) return;
    const to = props.reveal.to?.();
    // Only the body scrolls (never the page or the map): `to`'s top to the body's top.
    scroller.scrollTop = to
      ? scroller.scrollTop + to.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      : 0;
    to?.focus({ preventScroll: true });
  }, [props.reveal?.key]);
  const drag = useRef<{
    y: number;
    from: number;
    last: { y: number; t: number };
    velocity: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  // A phone on its side takes the short peek and the side sheet, as the stylesheet does.
  const short = useMediaQuery(SHORT_MEDIA);
  const heights = sheetDetentHeights(props.mapHeight, 'web', short);
  const height = (d: { y: number; from: number }, y: number) =>
    Math.max(heights.peek, Math.min(heights.full, d.from + d.y - y));
  /** Moves the map's chrome clear of the sheet, `px` tall (sheetLayout). */
  const lift = (px: number) => {
    const map = { width: props.mapWidth, height: props.mapHeight };
    const style = sheet.current?.parentElement?.style;
    const shifts = chromeShifts(sheetLayout(map, props.detent, 'web', short, px));
    for (const [name, value] of Object.entries(shifts)) style?.setProperty(name, `${value}px`);
  };
  useLayoutEffect(() => {
    lift(heights[props.detent]);
  }, [props.detent, heights[props.detent], props.mapWidth, short]);
  useLayoutEffect(() => {
    const parent = sheet.current?.parentElement;
    return () => {
      for (const name of SHIFTS) parent?.style.removeProperty(name);
    };
  }, []);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button, a, input, select, textarea'))
      return;
    const y = e.clientY;
    drag.current = { y, from: heights[props.detent], last: { y, t: e.timeStamp }, velocity: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dt = e.timeStamp - d.last.t;
    if (dt > 0) d.velocity = (e.clientY - d.last.y) / dt;
    d.last = { y: e.clientY, t: e.timeStamp };
    setDragging(true);
    // The live height goes straight to the element (CSSOM, which the strict CSP allows).
    const now = height(d, e.clientY);
    sheet.current?.style.setProperty('--sheet-drag', `${now}px`);
    lift(now);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d) return;
    lift(heights[props.detent]);
    const moved = Math.abs(e.clientY - d.y);
    // A tap on the handle zone (no drag) raises a peeking sheet.
    if (moved < 4) {
      if (props.detent === 'peek') props.onDetent('half');
      return;
    }
    props.onDetent(snapDetent(heights, props.detent, height(d, e.clientY), d.velocity));
  };
  const top = props.detent === 'full';
  return (
    <section
      ref={sheet}
      className={cx('map-sheet', `map-sheet--${props.detent}`, dragging && 'map-sheet--dragging')}
      aria-label={props.label}
    >
      <div
        className="map-sheet__handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
          lift(heights[props.detent]);
        }}
      >
        <span className="map-sheet__grabber" aria-hidden="true" />
        <div className="map-sheet__summary">{top && !props.fullSummary ? null : props.summary}</div>
        <button
          type="button"
          className="map-sheet__toggle"
          aria-label={top ? SHEET_TOGGLE.less : SHEET_TOGGLE.more}
          aria-expanded={props.detent !== 'peek'}
          // Show more raises it a detent; Show less, at full, lowers it to half (as in the app).
          onClick={() => props.onDetent(step(props.detent, top ? -1 : 1))}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            props.onDetent(step(props.detent, by));
          }}
        >
          {top ? (
            <ChevronDown size={ICON_SIZE.md} aria-hidden />
          ) : (
            <ChevronUp size={ICON_SIZE.md} aria-hidden />
          )}
        </button>
      </div>
      <div
        ref={body}
        className="map-sheet__body"
        onFocus={() => {
          if (props.detent === 'peek') props.onDetent('half');
        }}
      >
        {props.children}
      </div>
    </section>
  );
}
