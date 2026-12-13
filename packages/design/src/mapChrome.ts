// The map's chrome: the one spec for everything that floats over a map (docs/DESIGN.md "Map
// chrome"), shared by the app and the web, plus the pure helper that measures how much of the
// map that chrome covers. Plain numbers and functions: no DOM or React Native code here.
import { PHONE_VIEWPORTS } from './phones';
import { breakpoints, radii, sizes, spacing } from './sizes';
import type { ThemeColorToken, ThemeEffects } from './theme';
import { fitText, textWidth } from './textFit';
import { fontSize, fontWeight, fontWidth, textScale } from './type';

/** The sheet's draggable zone at its top, px: one tap target tall. */
const HANDLE_ZONE = sizes.minTapTarget;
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
const STAND_MARKER = 28;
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
const WEB_DRAW_BAR = {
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
const SHEET_PEEK = {
  web: { tall: 56, short: HANDLE_ZONE },
  app: { tall: APP_PEEK, short: APP_PEEK },
  editor: { tall: HANDLE_ZONE + EDITOR_TOOL_ROW, short: HANDLE_ZONE + EDITOR_TOOL_ROW },
  webEditor: { tall: WEB_EDITOR_PEEK, short: WEB_EDITOR_PEEK },
} as const;
export type ChromeSurface = keyof typeof SHEET_PEEK;

/** The map chrome spec, in px, ms and fractions. */
export const mapChrome = {
  /**
   * At rest, chrome may cover at most this fraction of the map: `phone` below the desktop
   * breakpoint (the phone at 390x844, the web at 390 and 500), `desktop` from it (1280). The
   * map is the area between the status or app bar and the tab bar. `smallPhone` at the iPhone
   * SE's width (375) and below.
   */
  // smallPhone: 48 px tap targets (the edit pill's Cancel and Done) set this floor at 375.
  budget: { phone: 0.25, smallPhone: 0.26, desktop: 0.15 },
  /** Gap between every piece of chrome and the map's edge. */
  inset: 12,
  /**
   * The one top pill. In the app: mesh dot, club name, the next time (up to `maxWidth`). On the
   * web, whose app bar or sidebar already names the club: the next time only, `width` wide, and
   * only where the conditions are not beside the map (phones and tablets): a tap drops the
   * conditions card, to the icon stack's left (at most `cardWidth`), so no cell wraps and the stack stays in reach.
   */
  pill: {
    height: sizes.minTapTarget,
    maxWidth: 300,
    width: 200,
    cardWidth: 480,
    /**
     * Its parts (redesign spec 6.4, 6.8), drawn `uiControl.pill` tall (its hit area `height`): the
     * mesh dot, the club's name at most `nameMax` wide, a 1 x `divider` rule, the time's `icon`,
     * `padding` px each side.
     */
    dot: 8,
    nameMax: 150,
    divider: 16,
    icon: 14,
    padding: { desktop: 12, touch: 14 },
  },
  /** The right-edge icon stack: Layers, (desktop) split zoom, Find me. */
  stack: {
    button: sizes.minTapTarget,
    gap: 8,
    /** The split zoom +/- control on desktop: one button wide, two tall. */
    zoomWidth: sizes.minTapTarget,
    zoomHeight: sizes.minTapTarget * 2,
  },
  /**
   * The joined HUD icon group (redesign spec 3, MapIconGroup): one HUD surface, cells divided by
   * 1 px hairlines, radius lg. Every cell is a full tap target, `cell` px square inside the
   * group's 1 px edge, on a desktop, on touch and in the app (UI Director's re-review,
   * 2026-12-06: Fit property measured 36 and 40 wide).
   */
  iconGroup: {
    cell: sizes.minTapTarget,
    /**
     * The app's cells are this wide, so each icon has its short name drawn under it ("Layers",
     * "Find me", "Property", "Search": the longest, Property, is 51 px in Archivo 500 at 13 px).
     * Owner, 2026-12-08: icons alone were not understood. Still `cell` tall at least.
     */
    labelledWidth: 52,
  },
  /**
   * The draw bar (drawing a property line, a zone or a shared shape): each tool is a column this
   * wide with its short name (DRAW_TOOL_SHORT) under its icon in up to two 13 px lines ("Move /
   * corner"). In the app its 48 px button is over the name; on the web the whole column is one
   * button `height` tall. Six fit across a 375 px phone's sheet; their hit areas never overlap.
   */
  drawTool: {
    width: 56,
    height: WEB_DRAW_BAR.tool,
  },
  /** The web's draw bar: its top `pad` and its count line (`WEB_DRAW_BAR`), over its tools. */
  drawBar: { pad: WEB_DRAW_BAR.pad, count: WEB_DRAW_BAR.count },
  /**
   * The app's compass (MapCompass): one more icon group cell under the group, on its surface and
   * edge, holding a dial that turns about the cell's middle. Along the dial's north, in px from
   * that middle (minus is toward north): the N (the `mapLabel` style, whose cap sits in the middle
   * of its line box) centred at `letter`, then the needle from its north tip at `needle.tip` to
   * its south tip `needle.length` on, widest (`needle.width`) halfway: its north half filled in
   * `alert`, its south half a muted `needle.outline` px outline, so north still stands out where
   * the two colours are alike (a red-light screen, colour-blind eyes). All of it stays within half the cell's inside width of the
   * middle, so no bearing clips it.
   */
  compass: {
    letter: -12,
    needle: { tip: -5, length: 22, width: 10, outline: 1.5 },
  },
  /**
   * The markers on a map (redesign spec 3), the app's and the web's: each in a
   * `sizes.minTapTarget` hit square, its label beside it (`labels`).
   */
  markers: {
    /** A stand: a `size` px square, radius md, card fill, 1 px edge, its type's `icon` px icon. */
    stand: { size: STAND_MARKER, icon: 16 },
    /** A hunter: a `size` px circle, initials 13/600, ringed `ring` px by its freshness. */
    hunter: { size: 32, ring: 2 },
    /**
     * Someone who asked for a hand, or is overdue: a hunter's circle and ring (`hunter`), so it
     * reads as a person, but filled `--warning-tint`, ringed solid `--warning` and holding an
     * `icon` px hand (an alarm clock when overdue) where the initials go. Ask for a Hand's own
     * gold (docs/DESIGN.md): never red, never a siren or a flash, never like a 911 call.
     */
    help: { icon: 16 },
    /** The selected stand's ring, px (primary). */
    selectedRing: 2,
    /**
     * A stand picked up to move (held, or its menu's Move): drawn `scale` times its size with the
     * selected ring, so it reads as off the map and in hand until it is put down.
     */
    lifted: { scale: 1.25 },
    /**
     * You: a `dot` px dot with a `border` px ring (`MapPicture.youRing`: white in the field themes,
     * UI review 2026-12-09) and a `halo` px primary halo at `haloAlpha`;
     * your scent cone in primary, its fill at `cone.fill` and its `cone.width` px edge at `cone.edge`;
     * round it, how far off the fix may be (`accuracy`: the fix's own metres, drawn to the map's
     * scale), a primary wash at `accuracy.fill` inside a `accuracy.width` px primary edge at
     * `accuracy.edge` over a `accuracy.casing` px casing in the dot's ring colour (`youRing`,
     * white in the field themes), so the edge reads over orange contours; never drawn smaller
     * than the halo (UI review 2026-12-08: Find me showed no position; 2026-12-09: the 1 px
     * orange edge was lost on the contours).
     */
    you: {
      dot: 16,
      border: 2.5,
      halo: 6,
      haloAlpha: 0.22,
      cone: { fill: 0.16, edge: 0.55, width: 1 },
      accuracy: { fill: 0.12, edge: 1, width: 1.5, casing: 3.5 },
    },
  },
  /** The bottom sheet on phones (the app, and the web below the desktop breakpoint). */
  sheet: {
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
  },
  /**
   * The single footer line: scale bar and attribution, bottom left, above the peek. It moves
   * with the sheet and keeps `clearance` px between its lowest ink and the sheet's top. One
   * line of the 13/16 detail text, so the phone's credit (OpenMapTiles' and OpenStreetMap's
   * required words) fits within the 25% chrome budget. The credit keeps `gap` px clear of the
   * scale's backing (UI Director's review, 2026-12-10: at 375 the credit crowded the scale).
   */
  footer: { height: 18, clearance: 8, gap: spacing.sm },
  /**
   * A layer's legend chip (docs/research/map-layers-2026-12-05.md "Legend"): bottom left, `gap`
   * px above the footer line (riding it, and beside a side sheet with it), its words 13 px: the
   * head on the HUD (`head`, below), the stops on the map halo (`labels.text`). Folded (as it first shows) it is one line drawn `line` px tall (its
   * hit area 48, added invisibly, as every control's): its colours as a strip of `strip` px
   * squares, the layer's name and its note ("Not a right to hunt"), as wide as its words. Opened
   * it is at most `width` wide: the name and note over the stops, each a
   * `swatch` px square edged in the map text's colour beside its words. Past `listHeight` the
   * stops scroll. Its X is a `dismiss` px HUD circle in a 48 px target.
   *
   * Its head (the folded line, and the opened legend's name and note) carries the safety line, so
   * it is not left to a halo: it sits on the HUD (`head.surface`, the theme's plate at HUD_ALPHA)
   * in the theme's text (`head.ink`), `head.pad` px in at each side, so it reads over every basemap
   * in both themes (UAT 2026-12-05: on Topo the haloless words all but vanished). The stops stay
   * on the halo.
   */
  legend: {
    width: 232,
    listHeight: 140,
    swatch: 12,
    strip: 10,
    line: 24,
    gap: 8,
    dismiss: 32,
    head: { surface: 'hud', ink: 'text', pad: 8 } as const satisfies {
      surface: keyof ThemeEffects;
      ink: ThemeColorToken;
      pad: number;
    },
  },
  /** Auto-hide while the map moves (pan, zoom, rotate). */
  autoHide: {
    /** Fade out (and back in) over this long. Instant under reduced motion. */
    fadeMs: 150,
    /** Chrome returns after the map has been still this long, or on a map tap. */
    idleMs: 1500,
    /** Chrome stays pinned from this long before an overdue time. */
    pinBeforeOverdueMs: 30 * 60 * 1000,
  },
  /**
   * Touch on the web's own map (the app's native map has its own gestures). Two fingers pinch
   * to zoom about their midpoint; a second tap within `doubleTapMs` of the first and within
   * `doubleTapSlop` px of it zooms one level in about it.
   */
  gestures: { doubleTapMs: 300, doubleTapSlop: 24 },
  /** Stand labels on the map. */
  labels: {
    maxWidth: 140,
    maxHeight: 32,
    /**
     * Below this map zoom, stands are icons only (the name shows on tap) and zones unnamed. A
     * club's whole ground framed on a phone or the clubhouse board is about zoom 13.5 to 14.5 (the
     * square-mile sample: 13.6 on a 390 px phone, 14.3 on the 1280 px board), so its names show
     * there; where two would overlap one still drops (`visibleLabels`). It was 15, which left
     * the framed map with no names at all (UI review 2026-12-04).
     */
    minZoom: 13,
    /** The stand marker a label sits beside, px (its tap target stays `sizes.minTapTarget`). */
    marker: STAND_MARKER,
    /** Gap between a hunter's marker edge and its label, px. */
    gap: 6,
    /**
     * Gap between a stand's marker edge and its name, px: wider than a hunter's, so the name sits
     * clear of the pin and of a zone's dashed edge running past it (UI review 2026-12-09, Night
     * Scout).
     */
    standGap: 10,
    /**
     * The label itself: no box, just the name over a halo. Its colours are the map style's
     * picture's `text` on its `halo` (colors.ts `stylePictures`), never the page's or app's theme:
     * light on dark on the aerial, Night Scout and (in its reds) Red light, dark on light on Topo's
     * paper (UI Director's review, 2026-12-11).
     */
    text: {
      size: fontSize.mapLabelMin,
      weight: fontWeight.semiBold,
      /** The halo's width around each glyph, px (redesign spec 2: 3 px; `sizes.mapHaloWidth`). */
      halo: sizes.mapHaloWidth,
    },
    /**
     * A zone's name: drawn like a stand's label (13 px semibold on the 3 px halo), letter-spaced
     * `letterSpacing` em so it reads as a place over the ground, and centred `drop` px inside the
     * zone's north edge. Where it would sit on a stand it gives way (`placeZoneLabels`): it moves
     * up or down by at most `maxShift` px, else it hides, so a tap there always lands on the stand.
     * A long name (a property's with its acreage) wraps onto `maxLines` lines before it is cut
     * (UI review 2026-12-08: "Oak Ridge Hunt…").
     */
    zone: { drop: 20, maxShift: sizes.minTapTarget, letterSpacing: 0.06, maxLines: 2 },
  },
  /**
   * Drawing on the map (the property line, a zone; "Map chrome" 7), the web and the app alike:
   * each corner is a dot of `corner` px radius (`closes` px for the first corner once a tap on it
   * closes the shape) in a `sizes.minTapTarget` square that takes its taps; the open line is
   * dashed; the cross where Add corner and Put at the cross put things reaches `cross` px each way.
   * A closed shape's middle has its move handle: a `handle.size` px circle (a corner's plate, ringed
   * like one) with the move arrows at `handle.icon` px, in the same 48 px square.
   */
  draw: {
    corner: 9,
    closes: 12,
    cross: 12,
    crossWidth: 2,
    handle: { size: STAND_MARKER, icon: 18 },
    line: { width: 3, dash: [8, 6] },
  },
  /**
   * The club's own lines over the imagery: the property line (a theme's `mapPictures[...].line`,
   * `mapLine` over `mapCasing`) heavy and solid on a whole dark casing, so it reads on the aerial,
   * on Topo's paper and on Night Scout alike and never as a road (the shared `propertyLineLayers`
   * draws it on every map). Widths in px. A zone's dashed edge, halo and wash are `zoneOutline`
   * (colors.ts), the app's and the web's alike.
   */
  lines: {
    property: { width: 4, casing: 7 },
    /** A zone lit up from its row beside the map: solid, in `primary`, over a stronger wash. */
    hotZone: { width: 2, fillOpacity: 0.14 },
  },
  /**
   * The footer line's scale bar: at most `maxWidth` px long, its end ticks `tick` px tall. The
   * bar and its length sit on a translucent `backing`, `pad` px round them with a small tag's
   * `radius` corner, so they read where place labels run under them on imagery and every basemap
   * (UI Director's review, 2026-12-10). The backing, the bar, its length and the credit draw in
   * the map style's picture (colors.ts `stylePictures`), never the app's theme (UI Director's
   * review of #367, 2026-12-11), on the app and the web alike.
   */
  scale: {
    maxWidth: 56,
    tick: 6,
    stroke: 1.5,
    backing: { pad: spacing.xs, radius: radii.sm },
  },
} as const;

/** The coverage budget for a map this many px wide. */
export function coverageBudget(viewportWidth: number): number {
  if (viewportWidth >= breakpoints.desktop) return mapChrome.budget.desktop;
  return viewportWidth <= PHONE_VIEWPORTS.sePortrait.width
    ? mapChrome.budget.smallPhone
    : mapChrome.budget.phone;
}

/** A rectangle in px, as `getBoundingClientRect()` and `onLayout` report one. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The fraction (0 to 1) of `viewport` that `overlays` cover. Overlays are clipped to the
 * viewport and where they overlap the area counts once. Empty or zero-size rects add nothing.
 */
export function coveredFraction(viewport: Rect, overlays: readonly Rect[]): number {
  const area = viewport.width * viewport.height;
  if (area <= 0) return 0;
  const right = viewport.x + viewport.width;
  const bottom = viewport.y + viewport.height;
  const clipped = overlays
    .map((r) => ({
      x0: Math.max(viewport.x, r.x),
      y0: Math.max(viewport.y, r.y),
      x1: Math.min(right, r.x + r.width),
      y1: Math.min(bottom, r.y + r.height),
    }))
    .filter((r) => r.x1 > r.x0 && r.y1 > r.y0);
  // Sweep the distinct x edges; in each slab, merge the covered y intervals.
  const xs = [...new Set(clipped.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  let covered = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i]!;
    const x1 = xs[i + 1]!;
    const spans = clipped
      .filter((r) => r.x0 <= x0 && r.x1 >= x1)
      .map((r) => [r.y0, r.y1] as const)
      .sort((a, b) => a[0] - b[0]);
    let height = 0;
    let top = -Infinity;
    let end = -Infinity;
    for (const [y0, y1] of spans) {
      if (y0 > end) {
        height += end - top > 0 ? end - top : 0;
        top = y0;
        end = y1;
      } else if (y1 > end) end = y1;
    }
    height += end - top > 0 ? end - top : 0;
    covered += height * (x1 - x0);
  }
  return covered / area;
}

/**
 * How a screenshot holds its map chrome's coverage: to the budget (the run fails above it: at
 * rest, drawing, placing a stand) or reported only (a raised sheet or an open panel, over the
 * budget by design). The web's shoot and the app's screenshot job both use it.
 */
export type CoverageCheck = 'budget' | 'report';

/** A coverage measurement against the budget for that width. */
export interface CoverageReport {
  fraction: number;
  budget: number;
  withinBudget: boolean;
}

/**
 * `coveredFraction` checked against the budget for the screen: `screenWidth` is the window's
 * width (1280 on a desktop whose map sits beside a rail and a panel), the map's own by default.
 */
export function measureCoverage(
  viewport: Rect,
  overlays: readonly Rect[],
  screenWidth: number = viewport.width,
): CoverageReport {
  const fraction = coveredFraction(viewport, overlays);
  const budget = coverageBudget(screenWidth);
  return { fraction, budget, withinBudget: fraction <= budget };
}

/** `0.1834` → `"18.3%"`, for test messages and PR reports. */
export const formatCoverage = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

/** What keeps the chrome on screen while the map moves. */
export interface ChromePinInput {
  now: number;
  /** When the overdue alert goes out (sunset plus the club's grace), if known. */
  overdueAt?: number | undefined;
  /** An alert (Ask for a Hand, overdue) is open. */
  alertActive?: boolean | undefined;
  /** The mesh has gone quiet (no radio heard). */
  meshQuiet?: boolean | undefined;
}

/**
 * Whether the chrome stays pinned (never auto-hides): during an active alert, while the mesh is
 * quiet, and from `pinBeforeOverdueMs` before an overdue time until it has passed.
 */
export function chromePinned(input: ChromePinInput): boolean {
  if (input.alertActive || input.meshQuiet) return true;
  const at = input.overdueAt;
  if (at === undefined || !Number.isFinite(at)) return false;
  return input.now >= at - mapChrome.autoHide.pinBeforeOverdueMs && input.now <= at;
}

/** Whether two rects overlap (touching edges do not). */
export const rectsOverlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A marker and the label it would show, in map px. */
export interface LabelCandidate {
  id: string;
  marker: Rect;
  label: Rect;
}

/**
 * Which markers show their label: none below `labels.minZoom` but the `selected` one; above it,
 * each in turn (the selected one first) unless its label would overlap a label already shown (or
 * one of `taken`) or another marker. None shows over `covered` (what the sheet takes of the map: `sheetCovers`),
 * the selected one neither: a name never sits under the sheet. The rest are icons only, and
 * show their name on a tap.
 */
export function visibleLabels(
  candidates: readonly LabelCandidate[],
  zoom: number,
  selected?: string | null,
  covered: readonly Rect[] = [],
  taken: readonly Rect[] = [],
): Set<string> {
  const shown = new Set<string>();
  const ordered = [...candidates].sort(
    (a, b) => Number(b.id === selected) - Number(a.id === selected),
  );
  // `taken`: what is already on the map (the hunters' markers and labels) counts as shown.
  const placed: Rect[] = [...taken];
  for (const c of ordered) {
    const chosen = c.id === selected;
    if (!chosen && zoom < mapChrome.labels.minZoom) continue;
    if (covered.some((r) => rectsOverlap(r, c.label))) continue;
    const blocked =
      placed.some((r) => rectsOverlap(r, c.label)) ||
      candidates.some((o) => o.id !== c.id && rectsOverlap(o.marker, c.label));
    if (blocked && !chosen) continue;
    shown.add(c.id);
    placed.push(c.label);
  }
  return shown;
}

/** Room kept between a marker's label (or plate) and the map's edge, px. */
export const PLATE_EDGE_ROOM = 8;

/**
 * Which side of its marker a plate goes: the right, unless it would cross the map's right edge
 * there and fits on the left (a stand on the property's east side).
 */
export function plateSide(
  markerX: number,
  offset: number,
  plateWidth: number,
  mapWidth: number,
): 'right' | 'left' {
  const fitsRight = markerX + offset + plateWidth <= mapWidth - PLATE_EDGE_ROOM;
  if (fitsRight) return 'right';
  const fitsLeft = markerX - offset - plateWidth >= PLATE_EDGE_ROOM;
  if (fitsLeft) return 'left';
  // Neither fits (a very narrow map): the side with more room.
  return markerX > mapWidth / 2 ? 'left' : 'right';
}

/** One line of map label text at `scale` times its size, px (13/16, the 1.25 leading rounded up). */
const labelLineHeight = (scale: number) => Math.ceil(mapChrome.labels.text.size * scale * 1.25);

/** A map label's height, px: `lines` lines of its text at `scale` times its size, over its halo. */
export const labelBlockHeight = (lines: number, scale = 1) =>
  lines * labelLineHeight(scale) + 2 * mapChrome.labels.text.halo;

/** A map label's height: one line of its text over its halo, within `labels.maxHeight`. */
export const LABEL_HEIGHT = labelBlockHeight(1);

/** From a stand marker's centre to its label's near edge: half the marker, then its gap. */
export const LABEL_FROM_CENTRE = mapChrome.labels.marker / 2 + mapChrome.labels.standGap;

/** A zone name's letter spacing, px (`labels.zone.letterSpacing` em of the label's size). */
export const ZONE_LABEL_SPACING = mapChrome.labels.zone.letterSpacing * mapChrome.labels.text.size;

/**
 * How many lines `text` takes drawn `scale` times its size with `spacing` px between letters at
 * that size, in a box `maxPx` wide (by the `textWidth` estimate): word by word, a word wider than
 * a line breaking inside it, as React Native and the browser wrap.
 */
export function wrappedLines(text: string, maxPx: number, scale = 1, spacing = 0): number {
  const { size } = mapChrome.labels.text;
  const wide = (s: string) => (textWidth(s, size, fontWidth.normal) + s.length * spacing) * scale;
  const space = wide(' ');
  let lines = 1;
  // How much of the current line is taken, px.
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = wide(word);
    const next = used ? used + space + w : w;
    if (next <= maxPx) {
      used = next;
      continue;
    }
    if (used) lines += 1;
    // A word wider than a whole line breaks across as many lines as it needs.
    const parts = Math.max(1, Math.ceil(w / maxPx));
    lines += parts - 1;
    used = w - (parts - 1) * maxPx;
  }
  return lines;
}

/** A map label as drawn: its text, its width and height with the halo, and its line count. */
export interface MapLabelBox {
  text: string;
  width: number;
  height: number;
  lines: number;
  /** Its text as drawn at its own size, line by line (one line, or up to `maxLines`). */
  rows: readonly string[];
}

/**
 * A map label's text as drawn (cut to fit `labels.maxWidth` on one line at its 13 px size, or
 * wrapped word by word onto up to `maxLines` lines, the last cut) and its box with the halo, with
 * `spacing` px between letters (a zone's name: `ZONE_LABEL_SPACING`). At `scale` (the app follows
 * the system text size, up to 200%: `scale` 2) the text is drawn larger in the same
 * `labels.maxWidth` and can wrap: the box is as many lines tall as it takes (`wrappedLines`), so
 * placement keeps every line clear of other names and markers.
 */
export function mapLabelText(name: string, spacing = 0, scale = 1, maxLines = 1): MapLabelBox {
  const { maxWidth, text: spec } = mapChrome.labels;
  const wide = (s: string) => textWidth(s, spec.size, fontWidth.normal) + s.length * spacing;
  // Spacing widens each letter by the same share of an average letter.
  const share = 1 + spacing / textWidth('m', spec.size, fontWidth.normal);
  const room = maxWidth - 2 * spec.halo;
  const cut = (s: string) => fitText(s, room / share, spec.size, fontWidth.normal);
  const rows = maxLines > 1 ? wrapRows(name, room, maxLines, wide, cut) : [cut(name)];
  const text = rows.join(' ');
  const width = Math.min(maxWidth, 2 * spec.halo + Math.max(...rows.map(wide)) * scale);
  const lines = Math.max(rows.length, wrappedLines(text, room, scale, spacing));
  return { text, width, height: labelBlockHeight(lines, scale), lines, rows };
}

/**
 * `name` word by word onto at most `maxLines` lines `room` px wide (by `wide`), as
 * `wrappedLines` counts them; what does not fit the last line is cut there (`cut`).
 */
function wrapRows(
  name: string,
  room: number,
  maxLines: number,
  wide: (s: string) => number,
  cut: (s: string) => string,
): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let row = '';
  for (const [i, word] of words.entries()) {
    const next = row ? `${row} ${word}` : word;
    if (wide(next) <= room) {
      row = next;
      continue;
    }
    // The last line takes the rest, cut to fit.
    if (rows.length === maxLines - 1)
      return [...rows, cut([row, ...words.slice(i)].join(' ').trim())];
    // A word wider than a whole line is cut on its own line.
    rows.push(row || cut(word));
    row = row ? word : '';
  }
  return row ? [...rows, cut(row)] : rows;
}

/**
 * Where a stand's name sits from its marker: beside it on the right or the left, or centred under
 * or over it where neither side is clear (a hunter right beside the stand).
 */
export const STAND_LABEL_SIDES = ['right', 'left', 'below', 'above'] as const;
export type StandLabelSide = (typeof STAND_LABEL_SIDES)[number];

/**
 * A stand's label: its text, its box with the halo, its side, and where its box sits from the
 * marker's centre.
 */
export interface StandLabelLayout {
  text: string;
  width: number;
  /** Its height with the halo: one line, or more where large text wraps (`mapLabelText`). */
  height: number;
  side: StandLabelSide;
  /** The label's left edge, px from the marker's centre (negative on the left). */
  offset: number;
  /** The label's middle, px below the marker's centre (0 beside it; negative over it). */
  dy: number;
}

/** A stand label laid out on `side`: its near edge `LABEL_FROM_CENTRE` from the marker's centre. */
function sideLayout(
  side: StandLabelSide,
  label: { text: string; width: number; height: number },
): StandLabelLayout {
  const { width, height } = label;
  const across = LABEL_FROM_CENTRE + height / 2;
  const at = {
    right: { offset: LABEL_FROM_CENTRE, dy: 0 },
    left: { offset: -(LABEL_FROM_CENTRE + width), dy: 0 },
    below: { offset: -width / 2, dy: across },
    above: { offset: -width / 2, dy: -across },
  }[side];
  return { ...label, side, ...at };
}

/** The rect of a stand's label laid out by `layout` around a marker at (`x`, `y`). */
const labelRect = (layout: StandLabelLayout, x: number, y: number): Rect => ({
  x: x + layout.offset,
  y: y + layout.dy - layout.height / 2,
  width: layout.width,
  height: layout.height,
});

/**
 * Where a stand's label goes beside a marker at `markerX` (and `markerY`) on a map `mapWidth` px
 * wide: right of the stand, or left of it where the right would run off the map; and where that
 * side lies over `covered` (the sheet, `sheetCovers`) and the other does not, the other. Where
 * that side runs into `avoid` (a hunter's marker or name, another stand's target), the first of
 * the other side, under the marker and over it that is clear of `avoid` and `covered` and inside
 * the map's edges, so a stand with a hunter just beside it is still named (as a hunter's name
 * moves sides, `placeHunterLabels`); with none clear, the first side (`visibleLabels` then drops
 * it). Its text at `scale` times its size (`mapLabelText`).
 */
export function standLabelLayout(
  name: string,
  markerX: number,
  mapWidth: number,
  markerY = 0,
  covered: readonly Rect[] = [],
  scale = 1,
  avoid: readonly Rect[] = [],
): StandLabelLayout {
  const { text, width, height } = mapLabelText(name, 0, scale);
  const side = plateSide(markerX, LABEL_FROM_CENTRE, width, mapWidth);
  const at = (s: StandLabelSide) => sideLayout(s, { text, width, height });
  const layout = at(side);
  const flipped = at(side === 'right' ? 'left' : 'right');
  const rect = (l: StandLabelLayout) => labelRect(l, markerX, markerY);
  const hits = (l: StandLabelLayout, rects: readonly Rect[]) =>
    rects.some((r) => rectsOverlap(r, rect(l)));
  if (hits(layout, covered)) return hits(flipped, covered) ? layout : flipped;
  if (!hits(layout, avoid)) return layout;
  const onMap = (l: StandLabelLayout) => {
    const r = rect(l);
    return r.x >= PLATE_EDGE_ROOM && r.x + r.width <= mapWidth - PLATE_EDGE_ROOM && r.y >= 0;
  };
  const clear = [flipped, at('below'), at('above')].find(
    (l) => onMap(l) && !hits(l, covered) && !hits(l, avoid),
  );
  return clear ?? layout;
}

/** A stand marker's tap target at (`x`, `y`) on the map: `sizes.minTapTarget` square, centred. */
export function standTarget(x: number, y: number): Rect {
  const hit = sizes.minTapTarget;
  return { x: x - hit / 2, y: y - hit / 2, width: hit, height: hit };
}

/**
 * Stands close together (docs/DESIGN.md "Map chrome" 8): where stands' tap targets overlap, at
 * a low zoom or because they stand a few metres apart, no stand may hide another. So stands
 * whose targets overlap, directly or through a chain of them, share one picker: a tap anywhere
 * on any of their targets lists them all, one 48 px row each, and a row opens that stand. Each
 * such stand maps to its group (the ids in the order given, one array per group); a stand whose
 * target overlaps no other is not in the map, and a tap on it opens it at once.
 */
export function standGroups(
  points: readonly { id: string; x: number; y: number }[],
): Map<string, readonly string[]> {
  const targets = points.map((p) => standTarget(p.x, p.y));
  // Union-find over the overlaps; each root keeps the lowest index, so groups keep the order.
  const root = points.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  targets.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      if (!rectsOverlap(a, targets[j]!)) continue;
      const [ri, rj] = [find(i), find(j)];
      if (ri !== rj) root[Math.max(ri, rj)] = Math.min(ri, rj);
    }
  });
  const members = new Map<number, string[]>();
  points.forEach((p, i) => {
    const r = find(i);
    members.set(r, [...(members.get(r) ?? []), p.id]);
  });
  const groups = new Map<string, readonly string[]>();
  for (const ids of members.values()) {
    if (ids.length > 1) for (const id of ids) groups.set(id, ids);
  }
  return groups;
}

/**
 * The picker that lists stands close together (`standGroups`), the app's and the web's: its
 * title, then one `sizes.minTapTarget` row per stand. On the web it floats beside the tapped
 * stand, `width` px wide at most; the app lists them in a sheet.
 */
export const STAND_PICKER = { title: 'Which stand?', width: 264 } as const;

/**
 * A stand at (`x`, `y`) on the map as `visibleLabels` and `placeZoneLabels` see it: its 48 px
 * tap target and the label it would show (`standLabelLayout`, on the side clear of `avoid` where
 * one is), with that layout.
 */
export function standLabelCandidate(
  stand: { id: string; name: string },
  x: number,
  y: number,
  mapWidth: number,
  covered: readonly Rect[] = [],
  scale = 1,
  avoid: readonly Rect[] = [],
): LabelCandidate & { layout: StandLabelLayout } {
  const layout = standLabelLayout(stand.name, x, mapWidth, y, covered, scale, avoid);
  return { id: stand.id, marker: standTarget(x, y), label: labelRect(layout, x, y), layout };
}

/** A zone's or a property's name as placed: its text, its rows as drawn and its rect. */
export interface ZoneLabelBox {
  text: string;
  rows: readonly string[];
  rect: Rect;
}

/**
 * A zone's name: its text as drawn and its rect, centred `zone.drop` px below (`x`, `y`), its
 * text at `scale` times its size (`mapLabelText`).
 */
export function zoneLabelBox(name: string, x: number, y: number, scale = 1): ZoneLabelBox {
  const { text, width, height, rows } = mapLabelText(
    name,
    ZONE_LABEL_SPACING,
    scale,
    mapChrome.labels.zone.maxLines,
  );
  const cy = y + mapChrome.labels.zone.drop;
  return { text, rows, rect: { x: x - width / 2, y: cy - height / 2, width, height } };
}

const MARKERS = mapChrome.markers;

/** A marker as drawn, `size` px square, centred on (`x`, `y`) (its tap target is larger). */
const drawnMarker = (x: number, y: number, size: number): Rect => ({
  x: x - size / 2,
  y: y - size / 2,
  width: size,
  height: size,
});

/** A hunter's label: two lines (the name over how long ago), over its halo. */
export const HUNTER_LABEL_HEIGHT = labelBlockHeight(2);

/** From a hunter marker's centre to its label's near edge: half the circle, then the gap. */
const HUNTER_LABEL_FROM_CENTRE = MARKERS.hunter.size / 2 + mapChrome.labels.gap;

/** A hunter at (`x`, `y`) to label: their name over `detail` (how long ago they were heard). */
export interface HunterLabelPoint extends MapLabelPoint {
  detail: string;
}

/**
 * Which hunters show their label, and on which side (redesign spec 3, HunterMarker): each in
 * turn, on the right, else the left, where its marker is clear of `covered` (the sheet, as
 * `plateClear`) and its label overlaps none of `covered`, no marker but its own (`markers`:
 * every stand and hunter as drawn) and no hunter label placed
 * before it. Hunters show at every zoom: who is out matters more than a place name, so stand
 * and zone names give way to them (`placeMapLabels`). Ids missing show the ring only. At
 * `scale` (large text) the name and the age each take as many lines as they wrap to.
 */
export function placeHunterLabels(
  hunters: readonly HunterLabelPoint[],
  mapWidth: number,
  markers: readonly { id: string; rect: Rect }[],
  covered: readonly Rect[] = [],
  scale = 1,
): Map<string, { side: 'right' | 'left'; rect: Rect }> {
  const placed = new Map<string, { side: 'right' | 'left'; rect: Rect }>();
  for (const h of hunters) {
    // A hunter under the sheet keeps the ring only: no label is drawn out from under it.
    if (!plateClear(h.x, h.y, covered)) continue;
    const [name, detail] = [mapLabelText(h.name, 0, scale), mapLabelText(h.detail, 0, scale)];
    const width = Math.max(name.width, detail.width);
    const height = labelBlockHeight(name.lines + detail.lines, scale);
    const preferred = plateSide(h.x, HUNTER_LABEL_FROM_CENTRE, width, mapWidth);
    const sides =
      preferred === 'right' ? (['right', 'left'] as const) : (['left', 'right'] as const);
    const taken = [...covered, ...[...placed.values()].map((p) => p.rect)];
    for (const side of sides) {
      const x =
        side === 'right' ? h.x + HUNTER_LABEL_FROM_CENTRE : h.x - HUNTER_LABEL_FROM_CENTRE - width;
      const rect = { x, y: h.y - height / 2, width, height };
      const clear =
        !taken.some((r) => rectsOverlap(r, rect)) &&
        !markers.some((m) => m.id !== h.id && rectsOverlap(m.rect, rect));
      if (clear) {
        placed.set(h.id, { side, rect });
        break;
      }
    }
  }
  return placed;
}

/**
 * Where `label` goes so it overlaps none of `obstacles`: where it is, else moved straight up or
 * down just clear of one (with `labels.gap` to spare), the smallest move first and down before
 * up, at most `maxShift` px. Null when no such place exists: the label hides.
 */
export function giveWay(
  label: Rect,
  obstacles: readonly Rect[],
  maxShift: number = mapChrome.labels.zone.maxShift,
): Rect | null {
  const gap = mapChrome.labels.gap;
  const clear = (r: Rect) => !obstacles.some((o) => rectsOverlap(o, r));
  if (clear(label)) return label;
  const across = obstacles.filter((o) => o.x < label.x + label.width && label.x < o.x + o.width);
  const moves = across
    .flatMap((o) => [o.y + o.height + gap - label.y, o.y - gap - (label.y + label.height)])
    .filter((dy) => Math.abs(dy) <= maxShift)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  for (const dy of moves) {
    const moved = { ...label, y: label.y + dy };
    if (clear(moved)) return moved;
  }
  return null;
}

/**
 * The zone labels that show, and where (docs/DESIGN.md "Map chrome" 8): none below
 * `labels.minZoom`; above it each, in order, gives way (`giveWay`) to `obstacles` (the stands'
 * tap targets and their shown labels) and to the zone labels already placed, so a tap on a
 * stand never lands on a zone's name. Ids missing from the result are hidden.
 */
export function placeZoneLabels(
  labels: readonly { id: string; rect: Rect }[],
  obstacles: readonly Rect[],
  zoom: number,
): Map<string, Rect> {
  const placed = new Map<string, Rect>();
  if (zoom < mapChrome.labels.minZoom) return placed;
  for (const { id, rect } of labels) {
    const at = giveWay(rect, [...obstacles, ...placed.values()]);
    if (at) placed.set(id, at);
  }
  return placed;
}

/** A stand or a zone to label, at (`x`, `y`) in map px. */
export interface MapLabelPoint {
  id: string;
  name: string;
  x: number;
  y: number;
}

/**
 * Every name the map shows, the stands' (and on which side) and the zones' (and where), and
 * the stands close together that share a picker (`standGroups`).
 */
export interface PlacedMapLabels {
  stands: Map<string, StandLabelLayout>;
  zones: Map<string, ZoneLabelBox>;
  groups: Map<string, readonly string[]>;
}

/** With them, the hunters whose label shows and on which side (`placeHunterLabels`). */
export interface PlacedMapLabelsWithHunters extends PlacedMapLabels {
  hunters: Map<string, 'right' | 'left'>;
}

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
 * Whether a marker at (`x`, `y`) shows its plate: its 48 px target is clear of `covered`
 * (`sheetCovers`), so no plate is drawn out from under the sheet (a hunter's plate;
 * `placeMapLabels` places the stands' and zones' names).
 */
export const plateClear = (x: number, y: number, covered: readonly Rect[]) =>
  !covered.some((r) => rectsOverlap(r, standTarget(x, y)));

/**
 * Which names a map `mapWidth` px wide at `zoom` shows, and where (docs/DESIGN.md "Map chrome"
 * 8), the one rule for the app and the web: stands by `visibleLabels`, on the side
 * `standLabelLayout` picks (clear of the hunters and the other stands where it can be); then each zone's name (`zoneLabelBox`, at the point given for it)
 * by `placeZoneLabels`, giving way to every stand's 48 px target and every shown stand name, so
 * a tap on a stand never lands on a zone's name. With `covered` (what the sheet and its footer
 * line take of the map, `sheetCovers`), the names give way to the sheet: a stand's name
 * goes on the side clear of it, else it hides, and a zone's name moves or hides (`giveWay`)
 * rather than sit under the sheet. With `hunters`, their names go first (`placeHunterLabels`), and
 * every stand and zone name gives way to each hunter's 48 px target and shown label, so no two
 * names are ever drawn over each other. Ids missing from a map show no name. With them, at
 * every zoom, the stands whose targets overlap (`standGroups`). `textScale` is how many times
 * its 13 px size the text is drawn: the app follows the system text size up to 200%, where a
 * name can wrap within its 140 px, and each label's box is as tall as its lines (`mapLabelText`).
 *
 * Hunters are the app's alone. The web never has a hunter's position (positions travel only over
 * the mesh, and the club API stores none: the web's "Out now" says "Live in the app only."), so
 * the web passes none and places stands and zones only; nor does it scale text (the browser's
 * zoom scales the whole map, so its `textScale` is 1).
 */
export function placeMapLabels(
  stands: readonly MapLabelPoint[],
  zones: readonly MapLabelPoint[],
  mapWidth: number,
  zoom: number,
  selected?: string | null,
  covered: readonly Rect[] = [],
  hunters: readonly HunterLabelPoint[] = [],
  textScale = 1,
): PlacedMapLabelsWithHunters {
  const hunterTargets = hunters.map((h) => standTarget(h.x, h.y));
  const people = placeHunterLabels(
    hunters,
    mapWidth,
    [
      ...hunters.map((h) => ({ id: h.id, rect: drawnMarker(h.x, h.y, MARKERS.hunter.size) })),
      ...stands.map((s) => ({
        id: `stand:${s.id}`,
        rect: drawnMarker(s.x, s.y, MARKERS.stand.size),
      })),
    ],
    covered,
    textScale,
  );
  const hunterRects = [...hunterTargets, ...[...people.values()].map((p) => p.rect)];
  // Each stand's name on the side clear of the hunters and the other stands, where one is.
  const candidates = stands.map((s) =>
    standLabelCandidate(s, s.x, s.y, mapWidth, covered, textScale, [
      ...hunterRects,
      ...stands.filter((o) => o.id !== s.id).map((o) => standTarget(o.x, o.y)),
    ]),
  );
  const shown = visibleLabels(candidates, zoom, selected, covered, hunterRects);
  const standLabels = new Map<string, StandLabelLayout>();
  const obstacles: Rect[] = [...covered, ...hunterRects];
  candidates.forEach((candidate, i) => {
    obstacles.push(candidate.marker);
    if (!shown.has(candidate.id)) return;
    standLabels.set(stands[i]!.id, candidate.layout);
    obstacles.push(candidate.label);
  });
  const boxes = zones.map((z) => ({ id: z.id, ...zoneLabelBox(z.name, z.x, z.y, textScale) }));
  const placed = placeZoneLabels(boxes, obstacles, zoom);
  const zoneLabels = new Map<string, ZoneLabelBox>();
  for (const { id, text, rows } of boxes) {
    const rect = placed.get(id);
    if (rect) zoneLabels.set(id, { text, rows, rect });
  }
  const hunterSides = new Map([...people].map(([id, { side }]) => [id, side]));
  return {
    stands: standLabels,
    zones: zoneLabels,
    groups: standGroups(stands),
    hunters: hunterSides,
  };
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
