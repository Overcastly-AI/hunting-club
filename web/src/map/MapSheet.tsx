// The bottom sheet over the map on phones and tablets (redesign spec 6.5: `card`, radius 12 at
// the top, the HUD's edge, a 36 x 4 grabber): peek, half and full (mapChrome.sheet), dragged by
// its 48 px handle zone, settling on the nearest
// detent or, flicked, on the next one its way (snapDetent). The peek never hides. The handle's
// button moves it from the keyboard (Enter, or the up and down arrows), and focus moving into
// a peeking sheet raises it, so nothing focused is out of sight. At full its handle zone is just
// the grabber and the collapse button (the app bar already names the club; an editor keeps its
// draw bar there), and it covers the map (the page hides the map's chrome). When it rises the
// page can say where its body scrolls to (`reveal`): a section's heading, or the top. On a
// phone on its side (SHORT_MEDIA) it is the side sheet instead: docked bottom left, beside the open map even at full (mapChrome.sheet.side). Where it sits moves the map's
// chrome clear of it (sheetLayout, as variables on its parent, live while dragging): the footer
// line rides it up (--map-footer-lift) or sits beside it (--map-footer-shift), and the pill moves
// beside a side sheet that reaches it (--map-pill-shift). Mouse, touch and pen drag it alike.
import {
  SHEET_DETENTS,
  SHORT_MEDIA,
  SHEET_TOGGLE,
  sheetDetentHeights,
  sheetLayout,
  THEME_ATTRIBUTE,
  type SheetDetent,
  type SheetLayout,
  type ThemeName,
} from '@huntclub/design';
import { Button } from '@huntclub/ui/components/button';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { sheetFrame, sheetGrabber, sheetHandle } from './classes';
import { MAP_SLOTS } from './slots';
import { useSheetDrag, useSheetReveal, type SheetReveal } from './useSheetDrag';

/** The variables the sheet sets on its parent for the map's chrome, in px. */
const chromeShifts = ({ footer, pillShift }: SheetLayout) => ({
  '--map-footer-lift': footer.lift,
  '--map-footer-shift': footer.shift,
  '--map-pill-shift': pillShift,
});
const SHIFTS = Object.keys(chromeShifts(sheetLayout({ width: 0, height: 0 }, 'peek')));

/** The sheet at each detent, following a drag with no easing. */
const SHEET_CLASS = cn(
  // On a phone on its side, the side sheet: docked bottom left, the map open beside it.
  sheetFrame,
  'transition-[height] duration-200 ease-out data-dragging:h-(--sheet-drag) data-dragging:transition-none',
  'data-[detent=peek]:h-(--map-chrome-sheet-peek) data-[detent=half]:h-(--map-chrome-sheet-half) data-[detent=full]:h-(--map-chrome-sheet-full)',
  // An editor's peek holds its draw bar: the count line over the labelled tools.
  'data-[detent=peek]:data-[surface=webEditor]:h-(--map-chrome-sheet-peek-editor)',
);

const step = (detent: SheetDetent, by: 1 | -1): SheetDetent => {
  const at = SHEET_DETENTS.indexOf(detent) + by;
  return SHEET_DETENTS[Math.max(0, Math.min(SHEET_DETENTS.length - 1, at))]!;
};

interface MapSheetProps {
  /** Names the sheet for screen readers. */
  label: string;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  /** The size of the map the sheet rises over, in px. */
  mapWidth: number;
  mapHeight: number;
  /** The one line in the handle zone: a summary, or the draw bar while editing. */
  summary: ReactNode;
  /** Which peek it has (`sheetPeek`): `web`, one summary line, or `webEditor`, the draw bar. */
  surface?: 'web' | 'webEditor';
  /** Keep the summary at full (the draw bar); else at full only the grabber heads the sheet. */
  fullSummary?: boolean;
  /** Where the body scrolls to after the sheet moves (SheetReveal). */
  reveal?: SheetReveal | null;
  /**
   * The theme of the surfaces over the map it rises over (`useSurfaceTheme`: a night style's own,
   * else the page's), for the sheet and what it portals out; the page's when none is given.
   */
  theme?: ThemeName;
  children: ReactNode;
}

/**
 * Moves the map's chrome clear of the sheet (sheetLayout, as variables on the sheet's parent):
 * at the detent's `height` whenever it or the map changes, and while dragging through the
 * returned `lift` (the sheet `px` tall). Leaving, it takes them away.
 */
function useChromeLift(
  sheet: RefObject<HTMLElement | null>,
  at: {
    mapWidth: number;
    mapHeight: number;
    detent: SheetDetent;
    surface: 'web' | 'webEditor';
    short: boolean;
    height: number;
  },
) {
  const lift = (px: number) => {
    const map = { width: at.mapWidth, height: at.mapHeight };
    const style = sheet.current?.parentElement?.style;
    const shifts = chromeShifts(sheetLayout(map, at.detent, at.surface, at.short, px));
    for (const [name, value] of Object.entries(shifts)) style?.setProperty(name, `${value}px`);
  };
  useLayoutEffect(() => {
    lift(at.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lift and heights are new each render; this re-lifts only when the detent's height or the map changes
  }, [at.detent, at.height, at.mapWidth, at.short, at.surface]);
  useLayoutEffect(() => {
    const parent = sheet.current?.parentElement;
    return () => {
      for (const name of SHIFTS) parent?.style.removeProperty(name);
    };
  }, [sheet]);
  return lift;
}

/**
 * Show more raises it a detent; Show less, at full, lowers it to half (as in the app). The up
 * and down arrows move it too.
 */
function SheetToggle(props: { detent: SheetDetent; onDetent: (detent: SheetDetent) => void }) {
  const top = props.detent === 'full';
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={top ? SHEET_TOGGLE.less : SHEET_TOGGLE.more}
      aria-expanded={props.detent !== 'peek'}
      onClick={() => props.onDetent(step(props.detent, top ? -1 : 1))}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        props.onDetent(step(props.detent, by));
      }}
    >
      {top ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
    </Button>
  );
}

/**
 * The handle zone (48 px, dragged by `handlers`): the grabber, then its line and the toggle. At
 * full it is edged off the body.
 */
function SheetHandle(props: {
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  /** Its line (none at full, past the grabber). */
  line: ReactNode;
  handlers: ReturnType<typeof useSheetDrag>['handlers'];
}) {
  const top = props.detent === 'full';
  return (
    <div
      data-slot={MAP_SLOTS.sheetHandle}
      className={cn(
        sheetHandle,
        'cursor-grab touch-none select-none',
        // The draw bar (MAP_SLOTS.drawBar) fills the editor's peek, Show more beside its count line.
        'has-[[data-slot=draw-bar]]:items-start has-[[data-slot=draw-bar]]:pt-(--map-chrome-draw-bar-pad) has-[[data-slot=draw-bar]]:pb-0',
        top && 'border-b border-border',
      )}
      {...props.handlers}
    >
      <span data-slot={MAP_SLOTS.sheetGrabber} aria-hidden="true" className={sheetGrabber} />
      <div className="min-w-0 flex-1">{props.line}</div>
      <SheetToggle detent={props.detent} onDetent={props.onDetent} />
    </div>
  );
}

export function MapSheet(props: MapSheetProps) {
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useSheetReveal(body, props.reveal);
  // A phone on its side takes the short peek and the side sheet, as the stylesheet does.
  const short = useMediaQuery(SHORT_MEDIA);
  const surface = props.surface ?? 'web';
  const heights = sheetDetentHeights(props.mapHeight, surface, short);
  const lift = useChromeLift(sheet, { ...props, surface, short, height: heights[props.detent] });
  const { dragging, handlers } = useSheetDrag({ ...props, sheet, heights, lift });
  const top = props.detent === 'full';
  return (
    // What it portals out (a menu, a dialog) takes its theme too; a provider adds no element, so
    // the sheet's parent is still the view it sets the chrome's shifts on.
    <PortalTheme.Provider value={props.theme ?? null}>
      <section
        ref={sheet}
        data-slot={MAP_SLOTS.sheet}
        data-detent={props.detent}
        data-surface={surface}
        data-dragging={dragging || undefined}
        {...(props.theme ? { [THEME_ATTRIBUTE]: props.theme } : {})}
        aria-label={props.label}
        className={SHEET_CLASS}
      >
        <SheetHandle
          detent={props.detent}
          onDetent={props.onDetent}
          line={top && !props.fullSummary ? null : props.summary}
          handlers={handlers}
        />
        <div
          ref={body}
          data-slot={MAP_SLOTS.sheetBody}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8"
          onFocus={() => {
            if (props.detent === 'peek') props.onDetent('half');
          }}
        >
          {props.children}
        </div>
      </section>
    </PortalTheme.Provider>
  );
}
