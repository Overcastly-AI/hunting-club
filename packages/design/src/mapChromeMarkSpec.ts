// The map chrome's marks on the map (mapChromeSpec.ts): markers, labels, drawing, the club's lines
// and the scale bar. Internal to the design package: mapChrome.ts publishes them in `mapChrome`.
import { radii, sizes, spacing } from './sizes';
import { fontSize, fontWeight } from './type';
import { STAND_MARKER } from './mapChromeSheetSpec';

/** What `mapChrome` holds about the marks on the map. */
export const MAP_MARKS = {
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
