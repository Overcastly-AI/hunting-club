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
 * A club area's outline (docs/DESIGN.md "Dotted club areas"): round dots in the map's text colour
 * over a dark casing (`casing`) and a light wash of it, on the app's maps and the web plan alike.
 * On a light basemap (Topo) the dots are the map's dark halo colour over the paper-white band, as
 * the property line's halo is (`boundary.onLight`). The app draws the dots as an icon placed
 * along the edge (`AREA_DOT_ICON`), not a MapLibre `line-dasharray`: on Android the dashed line
 * drew nothing at all, whatever the dash (UI review 2026-12-04). The web draws them as a
 * zero-length dash with round caps every `spacing` px.
 */
export const areaOutline = {
  color: colors.text,
  /** A dot's diameter, px. */
  width: 2.5,
  /** Dot centre to dot centre along the edge, px. */
  spacing: 6,
  fillOpacity: 0.1,
  /**
   * Under the dots, a soft band of the map's halo colour, as the property line has its casing:
   * 1.5 px dots alone at a 6 % wash all but vanished on the aerial at the zoom a club's whole
   * ground is framed at (UI review 2026-12-04). On Topo the band is the paper-white stroke.
   */
  casing: { color: colors.mapHalo, width: 5, opacity: 0.55 },
  onLight: { color: boundary.onLight.halo, casingColor: boundary.onLight.stroke },
} as const;

/**
 * The app's area dot (`areaOutline`): a round dot drawn as a MapLibre SDF icon, so one image
 * takes the dots' colour from `icon-color` (`areaOutline.color`, or `onLight.color` on Topo).
 * `npm run icons -w @huntclub/design` writes it to app/assets from `areaDotSvg`. In the image the
 * dot is `radius` px; its alpha is a distance field as MapLibre reads one: 0.75 on the dot's
 * edge, changing by 1/8 per px (`falloff` px of it outside the dot).
 */
export const AREA_DOT_ICON = {
  file: 'area-dot.png',
  /** The image's name in each map's style. */
  name: 'club-area-dot',
  radius: 12,
  falloff: 6,
} as const;

/** The dot icon's width and height, px. */
export const AREA_DOT_SIZE = 2 * (AREA_DOT_ICON.radius + AREA_DOT_ICON.falloff);

/** The dot icon's `icon-size`: the image's dot scaled to `areaOutline.width`. */
export const AREA_DOT_SCALE = areaOutline.width / (2 * AREA_DOT_ICON.radius);

/**
 * The dot icon as SVG: a radial distance field, opaque to 2 px inside the edge (alpha 1 at
 * 0.75 + 2/8), 0.75 on it, clear `falloff` px out. Only its alpha is read (an SDF icon).
 */
export function areaDotSvg(): string {
  const size = AREA_DOT_SIZE;
  const centre = size / 2;
  const opaque = (AREA_DOT_ICON.radius - 2) / centre;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<defs><radialGradient id="dot" cx="${centre}" cy="${centre}" r="${centre}" gradientUnits="userSpaceOnUse">`,
    `<stop offset="${opaque}" stop-color="${areaOutline.color}" stop-opacity="1"/>`,
    `<stop offset="1" stop-color="${areaOutline.color}" stop-opacity="0"/>`,
    `</radialGradient></defs>`,
    `<rect width="${size}" height="${size}" fill="url(#dot)"/>`,
    `</svg>`,
  ].join('');
}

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
