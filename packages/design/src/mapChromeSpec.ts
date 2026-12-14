// The map's chrome: the one spec for everything that floats over a map (docs/DESIGN.md "Map
// chrome"), shared by the app and the web, plus the pure helper that measures how much of the
// map that chrome covers. Plain numbers and functions: no DOM or React Native code here.
import { sizes, spacing } from './sizes';
import type { ThemeColorToken, ThemeEffects } from './theme';

import { MAP_MARKS } from './mapChromeMarkSpec';
import { SHEET, SHEET_PEEK, WEB_DRAW_BAR } from './mapChromeSheetSpec';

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
  markers: MAP_MARKS.markers,
  sheet: SHEET,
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
  labels: MAP_MARKS.labels,
  draw: MAP_MARKS.draw,
  lines: MAP_MARKS.lines,
  scale: MAP_MARKS.scale,
} as const;
