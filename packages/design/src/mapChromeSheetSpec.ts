// The map chrome's bottom sheet (mapChrome.sheet, mapChromeSpec.ts): its peek on each surface and
// window, and the rows that set it. Internal to the design package: mapChrome.ts publishes it.
import { sizes } from './sizes';
import { textScale } from './type';

/** The sheet's draggable zone at its top, px: one tap target tall. */
export const HANDLE_ZONE = sizes.minTapTarget;
/**
 * The grabber (redesign spec 3, 6.8): `sizes.grabberWidth` x `sizes.grabberHeight`, `top` px
 * from the sheet's top; in the app the action row starts `gap` px under it.
 */
const GRABBER = { top: 6, gap: 10 } as const;
/**
 * The app's action row (redesign spec 6.8): the status block, Ask for a Hand (48 x 48) and Check
 * In or Check Out (48 tall), side by side; one tap target tall.
 */
const ACTION_ROW = sizes.minTapTarget;
/** Under the app's action row, above the tab bar, px. */
const PEEK_FOOT = 20;
/** The app's peek: the grabber band, the action row and its foot (88). */
const APP_PEEK = GRABBER.top + sizes.grabberHeight + GRABBER.gap + ACTION_ROW + PEEK_FOOT;
/** A stand marker's square, px (redesign spec 3): `markers.stand` and the label beside it. */
export const STAND_MARKER = 28;
/** The club map editor's tool row (the draw bar), under its 48 px grabber zone. */
const EDITOR_TOOL_ROW = 56;
/**
 * The web's draw bar in a phone's or tablet's sheet (and atop the desktop's panel): `pad` under
 * the sheet's top, its count (or next step) line `count` tall, then its row of tools, each one
 * button `tool` tall: its icon over its short name in up to two 13 px lines (owner, 2026-12-08:
 * icons alone were not understood, and a tablet has no hover for a tooltip). The sheet's 48 px
 * Show more (the web kit's touch floor, `webControlSize`) is in its own column right of the bar,
 * so the count line need only hold the `label` line: it sits at the line's foot, `COUNT_GAP`
 * under the grabber. Not the Show more's height: at that the bar took an upright iPhone SE's map
 * to 25.7% while drawing.
 */
const COUNT_GAP = 2;
const DRAW_BAR_PAD = 4;
export const WEB_DRAW_BAR = {
  pad: DRAW_BAR_PAD,
  count: GRABBER.top + sizes.grabberHeight + COUNT_GAP + textScale.label.lineHeight - DRAW_BAR_PAD,
  tool: 64,
} as const;

/**
 * The sheet's peek on each surface and window, px: `tall` on most windows, `short` on a short one
 * (a phone on its side: `SHORT_WINDOW`, the web's `SHORT_MEDIA`), where the tall peek alone would
 * take about a quarter of the map. The web's is the grabber and one summary line (on a short
 * window, just the 48 px grabber zone with that line in it; redesign spec 6.5: 56 tall, the
 * grabber 6 from the top over one 46 px status row). The app's Map tab peeks 88 (redesign
 * spec 6.8): the grabber, then one 48 px row with the status, Ask for a Hand and Check In, on a
 * short window too, where it is the 360 px side sheet (`sheet.side`), under a tenth of the map.
 * The club map editor's is its 48 px grabber zone (grabber and status line) over its 56 px tool
 * row; the web's editors' (`webEditor`) is its draw bar (`WEB_DRAW_BAR`), the same on a short
 * window. Every target stays 48 px or more.
 */
const WEB_EDITOR_PEEK = WEB_DRAW_BAR.pad + WEB_DRAW_BAR.count + WEB_DRAW_BAR.tool;
export const SHEET_PEEK = {
  web: { tall: 56, short: HANDLE_ZONE },
  app: { tall: APP_PEEK, short: APP_PEEK },
  editor: { tall: HANDLE_ZONE + EDITOR_TOOL_ROW, short: HANDLE_ZONE + EDITOR_TOOL_ROW },
  webEditor: { tall: WEB_EDITOR_PEEK, short: WEB_EDITOR_PEEK },
} as const;

/** The bottom sheet on phones (the app, and the web below the desktop breakpoint). */
export const SHEET = {
  /** The draggable zone at the top of the sheet; the web's short peek is just this. */
  handleZone: HANDLE_ZONE,
  /** The peek's height on each surface and window, px (`sheetPeek` picks one). Never hides. */
  peekBySurface: SHEET_PEEK,
  /** Where the grabber sits, and the app's gap from it to the action row. */
  grabber: GRABBER,
  /** The app's action row: the status, Ask for a Hand and Check In or Check Out. */
  actionRow: ACTION_ROW,
  /** Under the app's action row at its peek, px. */
  peekFoot: PEEK_FOOT,
  /**
   * The row's two controls (redesign spec 3): Check In or Check Out, the one primary, an
   * `actionRow` tall and at least `minWidth` wide, `padding` px each side; Ask for a Hand, an
   * `actionRow` square outline with an `icon` px hand.
   */
  checkIn: { minWidth: 128, padding: 20 },
  askForHand: { icon: 22 },
  /** The club map editor's tool row under its grabber zone. */
  editorToolRow: EDITOR_TOOL_ROW,
  detents: {
    /** px: the web's peek on most windows (`sheetPeek('web')`). */
    peek: SHEET_PEEK.web.tall,
    /** Fraction of the map's height. */
    half: 0.5,
    /**
     * Fraction of the map's height. The sheet covers the map, and the map's chrome hides
     * (but for a side sheet, whose full is `side.full`, beside the map).
     */
    full: 0.88,
  },
  /** A release faster than this (px per ms) moves one detent in the swipe's direction. */
  flickVelocity: 0.5,
  /**
   * On a short window (a phone on its side) the sheet is a side sheet: docked to the map's
   * bottom left, `width` px wide (never wider than the map), with the map open beside it. A
   * full-width peek would take a fifth of so short a map; this one takes under a tenth. It
   * rises from its peek to `half` of the map (three quarters: half of so short a map showed
   * only two rows) and, at full, to the map's whole height (`full`, a share of the map), where
   * it stands beside the map, never over it: the chrome stays, and the pill moves beside it
   * (`sheetLayout`).
   */
  side: { width: 360, half: 0.75, full: 1 },
} as const;
