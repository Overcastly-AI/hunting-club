// The bottom sheet over the map (mapChrome.ts): its detents and peek, where it sits at each, what
// the map's chrome does about it, and the room the open map keeps clear.
import { sizes } from './sizes';
import { SHEET_PEEK } from './mapChromeSheetSpec';
import { type ChromeSurface, mapChrome } from './mapChromeSpec';
import type { Rect } from './mapCoverage';

/**
 * The footer line's row, px from the map's bottom (or the sheet's top it rides): its height (the
 * scale bar on its backing, and the credit) and the chrome's inset under it.
 */
export const FOOTER_ROW = mapChrome.footer.height + mapChrome.inset;

/** The top pill's bottom, px from the map's top edge: what the map's other top chrome sits under. */
export const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;

/**
 * How wide the footer line may run on a map `mapWidth` px wide, px: inside the chrome's inset on
 * each side, less the side sheet it sits beside (`shift`, `sheetLayout`'s `footer.shift`; 0 over
 * a bottom sheet or with none). The credit is fitted to what the scale leaves of it
 * (`fitCredit`), the one rule for the app and the web, so beside a side sheet it never runs off
 * the map's right edge (UAT 2026-12-11, a phone on its side).
 */
export const footerLineWidth = (mapWidth: number, shift = 0) =>
  Math.max(0, mapWidth - 2 * mapChrome.inset - shift);

/**
 * What the sheet takes of a `map`-sized map at its `layout` (`sheetLayout`), px from the map's
 * top left plus `origin` (where the map starts on screen): the sheet itself and the footer line's
 * row, above a bottom sheet or beside a side one, as `openMapInsets` keeps them clear for the fit.
 * The map's names give way to it (`placeMapLabels`), so none sits under the sheet; above a side
 * sheet's peek the map is open, and names show there.
 */
export function sheetCovers(
  layout: SheetLayout,
  map: { width: number; height: number },
  origin: { x: number; y: number } = { x: 0, y: 0 },
): Rect[] {
  const row = FOOTER_ROW;
  const { lift, shift } = layout.footer;
  const at = (r: Rect): Rect => ({ ...r, x: r.x + origin.x, y: r.y + origin.y });
  return [
    layout.rect,
    { x: shift, y: map.height - lift - row, width: map.width - shift, height: row },
  ].map(at);
}

/**
 * The spoken names of the sheet's toggle: Show more raises it a detent; Show less, in the full
 * sheet's header beside the club's name, lowers it to half (the app and the web alike).
 */
export const SHEET_TOGGLE = { more: 'Show more', less: 'Show less' } as const;

/** The bottom sheet's detents, in order from lowest. */
export const SHEET_DETENTS = ['peek', 'half', 'full'] as const;
export type SheetDetent = (typeof SHEET_DETENTS)[number];

/**
 * The sheet's peek in px on `surface`: the short one on a short window (`isShortWindow` in the
 * app, `SHORT_MEDIA` on the web), else the tall one.
 */
export const sheetPeek = (surface: ChromeSurface, short = false) =>
  SHEET_PEEK[surface][short ? 'short' : 'tall'];

/**
 * Each detent's height in px on a map this tall, on `surface` (the web by default), on a short
 * window or not (`sheetPeek`; on a short window the side sheet's full is the map's height). A
 * peek measured taller than the spec's (`measuredPeek`: a status on two lines, large text) is
 * never cut: the sheet takes the measured height, and so does everything laid out from it
 * (`sheetLayout`, the footer line above it, `openMapInsets`).
 */
export function sheetDetentHeights(
  mapHeight: number,
  surface: ChromeSurface = 'web',
  short = false,
  measuredPeek = 0,
): Record<SheetDetent, number> {
  const { detents, side } = mapChrome.sheet;
  const peek = Math.max(sheetPeek(surface, short), measuredPeek);
  const half = short ? side.half : detents.half;
  const full = short ? side.full : detents.full;
  return {
    peek,
    half: Math.max(peek, Math.round(mapHeight * half)),
    full: Math.max(peek, Math.round(mapHeight * full)),
  };
}

/** The sheet's width over a map this wide: all of it, or on a short window the side sheet's. */
export const sheetWidth = (mapWidth: number, short = false) =>
  short ? Math.min(mapChrome.sheet.side.width, mapWidth) : mapWidth;

/** Where the sheet is over the map at one detent, and what the map's chrome does about it. */
export interface SheetLayout {
  /** The sheet's box, px from the map's top left: along the bottom, or (short) its bottom left. */
  rect: Rect;
  /** A side sheet (a short window): the map stays open beside it. */
  side: boolean;
  /** It covers the map (full, on any but a short window): the pill, stack and footer line hide. */
  covers: boolean;
  /**
   * What the map keeps clear for it when it fits the plan and puts the cross, px, beyond the
   * footer line's row (which a bottom sheet lifts, so the map keeps clear above it already): a
   * side sheet keeps its column on the `left` at every detent, so the open map is beside it, the
   * map's whole height (a short window's peek row under the plan would leave it a sliver), and
   * raising it never moves the plan.
   */
  room: { left: number; bottom: number };
  /** The footer line rides `lift` px up (over a bottom sheet) or `shift` px right (beside a side sheet). */
  footer: { lift: number; shift: number };
  /** The top pill moves this far right: beside a side sheet that reaches it. */
  pillShift: number;
}

/**
 * The sheet over a `map`-sized map at `detent` (or, while dragged or as measured, `height` px
 * tall) on `surface`, on a short window or not: the one layout rule for the app and the web.
 * Below a short window it runs along the bottom and lifts the footer line; at full it covers
 * the map. On a short window it is the side sheet (`sheet.side`): the footer line moves beside
 * it, and where it reaches the pill (its top above the pill's bottom and an inset) the pill
 * moves beside it too, so nothing is ever under it.
 */
export function sheetLayout(
  map: { width: number; height: number },
  detent: SheetDetent,
  surface: ChromeSurface = 'web',
  short = false,
  height: number = sheetDetentHeights(map.height, surface, short)[detent],
): SheetLayout {
  const width = sheetWidth(map.width, short);
  const rect = { x: 0, y: map.height - height, width, height };
  if (!short)
    return {
      rect,
      side: false,
      covers: detent === 'full',
      room: { left: 0, bottom: 0 },
      footer: { lift: height, shift: 0 },
      pillShift: 0,
    };
  const reachesPill = rect.y < PILL_BOTTOM + mapChrome.inset;
  return {
    rect,
    side: true,
    covers: false,
    room: { left: width, bottom: 0 },
    footer: { lift: 0, shift: width },
    pillShift: reachesPill ? width : 0,
  };
}

/**
 * What an editor keeps between the property and the open map's edges, px: half a corner's 48 px
 * target and the chrome's inset, so every corner can be tapped and the property is as large as
 * it can be (`openMapInsets`' `pad` while editing).
 */
export const EDIT_PADDING = sizes.minTapTarget / 2 + mapChrome.inset;

/** Room kept clear along each edge of a map, px. */
export interface MapInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The open map (docs/DESIGN.md "Map chrome" 7): what a map keeps clear when it fits the property
 * or puts the cross, the one rule for the app and the web. `top` is the pill's bottom (0 with no
 * pill), and `pad` is kept from the map's edges and from every piece of chrome: for an editor,
 * half a corner's 48 px target and the inset (so no corner handle sits under the chrome or off
 * the map); at rest, more ground. `sheetGap` (default `pad`) is kept beside a sheet. A bottom
 * sheet bounds it below, with the footer line's row over the sheet (`layout.footer.lift`); a
 * side sheet keeps its column on the left (`layout.room`), so the open map is beside it, the
 * map's whole height: a pill no wider than the column (`pillWidth`, by default the pill's
 * `maxWidth`) sits over the column too, until a sheet that reaches it moves it beside
 * (`layout.pillShift`); a wider pill (the app editor's, the map's width) keeps the top clear.
 * With no sheet (a desktop panel beside the map), only the footer line's row. With `handles`
 * (an editor: its corners' 48 px targets overhang the shape), `pad` is kept above the footer
 * line's row as well, as it is below the pill, so no corner handle lands on the scale bar or the
 * credit (UAT 2026-12-10, iPhone SE at 375x667) and the fitted shape centres on the cross.
 */
export function openMapInsets(
  layout: SheetLayout | null,
  chrome: { top: number; pad: number; sheetGap?: number; pillWidth?: number; handles?: boolean },
): MapInsets {
  const { pad, sheetGap = pad, pillWidth = mapChrome.pill.maxWidth, handles = false } = chrome;
  const room = layout?.room ?? { left: 0, bottom: 0 };
  const footer = (layout?.footer.lift ?? 0) + FOOTER_ROW + (handles ? pad : 0);
  const pillOverColumn =
    layout?.side && !layout.pillShift && mapChrome.inset + pillWidth <= layout.rect.width;
  return {
    top: (pillOverColumn ? 0 : chrome.top) + pad,
    right: pad,
    bottom: Math.max(room.bottom ? room.bottom + sheetGap : pad, footer),
    left: room.left ? room.left + sheetGap : pad,
  };
}

/**
 * Where a released sheet settles: a flick (faster than `sheet.flickVelocity`, in px per ms,
 * positive downward) moves to the next detent its way from `from`; a slow release snaps to the
 * detent nearest `height`.
 */
export function snapDetent(
  heights: Record<SheetDetent, number>,
  from: SheetDetent,
  height: number,
  velocity: number,
): SheetDetent {
  const at = SHEET_DETENTS.indexOf(from);
  if (Math.abs(velocity) > mapChrome.sheet.flickVelocity) {
    const next = at + (velocity < 0 ? 1 : -1);
    return SHEET_DETENTS[Math.max(0, Math.min(SHEET_DETENTS.length - 1, next))]!;
  }
  return SHEET_DETENTS.reduce((best, d) =>
    Math.abs(heights[d] - height) < Math.abs(heights[best] - height) ? d : best,
  );
}
