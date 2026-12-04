import { darkTheme } from './theme.ts';

const dark = darkTheme.colors;

/**
 * The map's own colours and the app's current screens (docs/DESIGN.md "Palette", dark).
 * New UI uses the semantic theme tokens (./theme.ts); every name here that is a theme colour
 * takes it from the dark theme, so each value has one source. Components must use these
 * tokens; never hard-code colors.
 *
 * Orange (`accent`) is reserved for three things: you, the main action and the selected
 * item. On the web it is also the dawn scene's sun and its light (dawnScene.ts).
 */
export const colors = {
  /** Floating panels, bottom sheet (the dark plate). */
  surface: dark.plate,
  /** Secondary buttons. */
  surfaceRaised: dark.raised,
  /** Dividers (hairlines). */
  border: dark.borderSubtle,
  /**
   * Outline of text inputs and other controls: at least MIN_UI_CONTRAST (3:1) against
   * both `surface` and `surfaceRaised`, so a field's edge is visible.
   */
  controlBorder: dark.borderControl,
  /** Primary text. */
  text: dark.text,
  /** Labels, inactive tabs. */
  textSecondary: dark.textSecondary,
  /** You marker, primary button (Check Out), active tab only; on the web, also the dawn scene's sun. */
  accent: dark.accent,
  /** Ask for a Hand outline and icon; stale position ring. */
  help: dark.warning,
  /** Fresh position ring, mesh connected. */
  fresh: dark.fresh,
  /** Unread badges, compass north. */
  alert: dark.alert,
  /** Wind arrow. */
  wind: dark.wind,
  /** Creek and pond names. */
  waterLabel: '#C9DCDD',
  /** 3 px outline behind all map text (the direction's halo; the picture is the same in both themes). */
  mapHalo: '#0B0D0E',
} as const;

/** Club property line: white at 85% plus a 1 px accent inner line. */
export const boundary = {
  stroke: 'rgba(255, 255, 255, 0.85)',
  width: 4,
  innerLine: colors.accent,
  innerLineWidth: 1,
  /**
   * On a light basemap (USGS Topo, near-white paper) the white line all but vanishes: it is
   * drawn wider and solid over a dark halo, with a wider inner line. The halo is the map's own
   * text halo, so the line reads at better than 3:1 on paper and on the aerial alike.
   */
  onLight: { stroke: '#FFFFFF', width: 5, halo: colors.mapHalo, haloWidth: 9, innerLineWidth: 2 },
} as const;

/**
 * A club area's outline (docs/DESIGN.md "Club areas"): one 2 px dashed line in the area colour
 * over a light halo, and a light wash of the colour inside, on the app's maps and the web plan
 * alike. The colour is the violet of a survey's overlay: no other map symbol uses it, it is
 * not the property line's white, and it reads at 3:1 or better on Topo's paper and against its
 * own halo on the aerial. Dashes are `dash` px on and `gap` px off. The app cuts them into
 * geometry (shared `edgeDashes`), laid afresh at each whole zoom in `dashZooms`, and draws them
 * as a plain line layer over a wider halo line: Android's software GL draws neither a
 * `line-dasharray` nor symbol icons (UI review 2026-12-04). The web draws the same dash and gap
 * as an SVG dash array. On a light basemap (Topo) the halo is drawn whole (`onLight`).
 */
export const areaOutline = {
  color: '#8A4FE0',
  /** The dashed line's width, px. */
  width: 2,
  /** A dash and the gap after it, px along the edge. */
  dash: 7,
  gap: 5,
  /**
   * The app lays its dashes at each whole zoom from `min` to `max` (below `min` the `min` dashes
   * show, above `max` the `max` ones). A club's whole ground is framed at zoom 13.5 to 14.5
   * (docs/DESIGN.md "Map chrome" 8).
   */
  dashZooms: { min: 11, max: 17 },
  fillOpacity: 0.12,
  /** The light band under the dashes, so they read on dark timber and pale fields alike. */
  halo: { color: '#FFFFFF', width: 5, opacity: 0.6 },
  onLight: { haloOpacity: 1 },
} as const;

export type ColorToken = keyof typeof colors;

/**
 * The club plan: the map the web admin draws from the club's own geometry (property line,
 * areas, stands) where it has no imagery. Its ground is the aerial's base tone and its
 * distance grid the aerial's contour tone (the direction's world), the same in both themes,
 * like the picture.
 */
export const mapPlanColors = {
  /**
   * The ground under the property: the admin's plan, and on the site the tone behind the aerial
   * stand-in (aerial.ts) while it loads and around it on wide screens.
   */
  mapGround: '#3B3A2D',
  /** The distance grid, drawn faintly over the ground. */
  mapGrid: '#D8C9A0',
} as const;

/**
 * The little pictures of each basemap in the phone's layers sheet (docs/DESIGN.md, "Layers as a
 * sheet: three basemap thumbnails"). They are imagery, not interface, so they are the same in
 * both themes; the values are the mockups' aerial stand-in and topo swatch (design-map-first
 * branch, styles.css).
 */
export const basemapSwatch = {
  /** Aerial: timber, a field, a creek. */
  woods: '#2C3323',
  field: '#A39160',
  water: '#17323B',
  /** Topo: paper, green woods, brown contours, blue water. */
  paper: '#E4DFC8',
  paperWoods: '#C5D6A8',
  contour: '#9A7B4F',
  topoWater: '#1B5EA6',
  /** Hybrid: aerial with pale contours over it. */
  hybridContour: '#F1E6C0',
} as const;
