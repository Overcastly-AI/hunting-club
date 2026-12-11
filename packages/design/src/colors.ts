import type { BasemapStyleId } from './basemaps.ts';
import { blendOver, rgbChannels } from './contrast.ts';
import {
  darkTheme,
  lightTheme,
  MAP_BACKING_ALPHA,
  RED_LIGHT_IMAGERY,
  redTheme,
  type ThemeName,
  withAlpha,
} from './theme.ts';

export * from './publicLand.ts';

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

/**
 * The club's line in the aerial illustration (aerial.ts, the site's and sign-in's art): white at
 * 85% plus a 1 px accent inner line. The live maps draw the property line from `mapPictures`.
 */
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
 * A club zone's outline (docs/DESIGN.md "Map chrome" 7): one 2 px dashed line in the zone colour
 * over a light halo, and a light wash of the colour inside, on the app's maps and the web plan
 * alike. The colour is the violet of a survey's overlay: no other map symbol uses it, it is
 * not the property line's white, and it reads at 3:1 or better on Topo's paper and against its
 * own halo on the aerial. Dashes are `dash` px on and `gap` px off. The app cuts them into
 * geometry (shared `edgeDashes`), laid afresh at each whole zoom in `dashZooms`, and draws them
 * as a plain line layer over a wider halo line: Android's software GL draws neither a
 * `line-dasharray` nor symbol icons (UI review 2026-12-04). The web draws the same dash and gap
 * as an SVG dash array. On a light basemap (Topo) the halo is drawn whole (`onLight`).
 */
export const zoneOutline = {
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
  /**
   * A zone with a hunter sharing zone only in it (Location privacy): a stronger wash of the same
   * colour, so "someone is in there" reads without a dot.
   */
  occupiedFillOpacity: 0.32,
  /** The light band under the dashes, so they read on dark timber and pale fields alike. */
  halo: { color: '#FFFFFF', width: 5, opacity: 0.6 },
  onLight: { haloOpacity: 1 },
} as const;

/**
 * A pin, line or area a hunter shared in a direct message (the app's chat-scoped overlay, never
 * the club's own map). Flagging-tape pink, the colour hunters tie on a branch to mark a trail or
 * a blood track: no club symbol uses it, it is not the zone violet or the property line's white
 * and orange, and it reads at 3:1 or better on Topo's paper and against its own dark halo. The
 * line is solid (club zones are dashed) over the map's dark text halo (club zones sit on a light
 * one), a shared area's wash is a little stronger than a club zone's, and a pin is a diamond (hunters
 * are circles, stands rounded squares), so the three never read as each other.
 */
export const sharedMark = {
  color: '#E0218A',
  /** The line's width, px. */
  width: 3,
  /** The dark band under the line, so it reads on pale fields and on paper. */
  halo: { color: colors.mapHalo, width: 7 },
  fillOpacity: 0.18,
  /** A pin: a diamond this many px across, edged `pinEdge` px in the halo colour. */
  pin: 22,
  pinEdge: 2,
  /**
   * The small map in a chat bubble: the shape drawn on the plan's ground (`mapPlanColors`), no
   * tiles, so a thread of them stays light on both platforms. `pad` keeps the shape off its edge.
   */
  preview: { width: 232, height: 116, pad: 16 },
} as const;

export type ColorToken = keyof typeof colors;

/**
 * The map's own picture in one theme: what is drawn on the map itself rather than the chrome
 * floating over it. Dark and daylight draw the same picture (imagery, not interface: the values
 * above); red light draws it in its own reds, and greys and dims the imagery under a veil
 * (`RED_LIGHT_IMAGERY`), so nothing on the map is bright or blue before dawn. Shapes still tell
 * the marks apart: the property line solid and cased, zones dashed, shared marks solid with a
 * diamond pin. Widths, dashes and opacities stay in `boundary`, `zoneOutline` and `sharedMark`.
 */
export interface MapPicture {
  /** Words and the scale bar on the map, and a legend swatch's edge. */
  readonly text: string;
  /** The 3 px outline behind every word on the map. */
  readonly halo: string;
  /** A quieter word on the same halo (a closed stand's name on the web). */
  readonly quiet: string;
  /**
   * The translucent backing behind the footer's scale bar and its length, so they read where
   * place labels run under them: `halo` at MAP_BACKING_ALPHA (#RRGGBBAA). The footer takes it,
   * with `text` and `halo`, from its map style's picture (`stylePictures`), on the app and the web.
   */
  readonly backing: string;
  /** Your heading's scent cone. */
  readonly you: string;
  /**
   * The ring round your dot: white in the field themes, so the orange dot reads apart from the
   * orange contours and the orange of the main action (UI review 2026-12-09); red light's dark
   * casing, so nothing is bright before dawn.
   */
  readonly youRing: string;
  /** The map's ground before tiles load (MapLibre's background). */
  readonly ground: string;
  /**
   * The club's property line and the dark casing under it (mapChrome.lines.property), and how
   * strongly both draw (`opacity`, 1 when absent; a style's `propertyLine`, Night Scout's dimmer).
   */
  readonly line: { readonly stroke: string; readonly casing: string; readonly opacity?: number };
  /** A club zone's dashed outline and wash, and the band under the dashes. */
  readonly zone: { readonly color: string; readonly halo: string };
  /** A pin, line or area shared in a direct message, and its band. */
  readonly shared: { readonly color: string; readonly halo: string };
  /** How the basemaps and overlays are drawn (raster paint and a veil), or as they are. */
  readonly imagery: typeof RED_LIGHT_IMAGERY | null;
}

/** The picture of the dark and daylight themes: the values above, as they always were. */
const FIELD_PICTURE: MapPicture = {
  text: colors.text,
  halo: colors.mapHalo,
  quiet: colors.textSecondary,
  backing: withAlpha(colors.mapHalo, MAP_BACKING_ALPHA),
  you: colors.accent,
  youRing: '#FFFFFF',
  ground: colors.surface,
  line: { stroke: dark.mapLine, casing: dark.mapCasing },
  zone: { color: zoneOutline.color, halo: zoneOutline.halo.color },
  shared: { color: sharedMark.color, halo: sharedMark.halo.color },
  imagery: null,
};

const red = redTheme.colors;

/** Red light's picture: its own reds on its near-black casing. */
const RED_LIGHT_PICTURE: MapPicture = {
  text: red.text,
  halo: red.mapCasing,
  quiet: red.textSecondary,
  backing: withAlpha(red.mapCasing, MAP_BACKING_ALPHA),
  you: red.accent,
  youRing: red.mapCasing,
  ground: red.canvas,
  line: { stroke: red.mapLine, casing: red.mapCasing },
  zone: { color: red.wind, halo: red.mapCasing },
  shared: { color: red.text, halo: red.mapCasing },
  imagery: RED_LIGHT_IMAGERY,
};

/**
 * An imagery colour (a legend's swatch of what the raster draws) as the map draws it in
 * `picture`: itself, or in red light the way MapLibre's raster paint and the veil draw it (the
 * average of its channels, times `brightnessMax`, under the veil), so a swatch matches the map.
 */
export function imageryColor(hex: string, picture: MapPicture): string {
  const { imagery } = picture;
  if (!imagery) return hex;
  const channels = rgbChannels(hex);
  const grey = ((channels[0] + channels[1] + channels[2]) / 3) * imagery.brightnessMax;
  const level = Math.round(grey * 255)
    .toString(16)
    .padStart(2, '0');
  return blendOver(imagery.veil, `#${level.repeat(3)}`, imagery.veilOpacity).toUpperCase();
}

/**
 * A veil for a picture of imagery the map's paint cannot reach (a basemap's thumbnail, a bundled
 * tile): drawn over it, it dims the brightest ground to about what the map shows in red light.
 * Null where the imagery is drawn as it is.
 */
export function imageryVeil(picture: MapPicture): { color: string; opacity: number } | null {
  const { imagery } = picture;
  if (!imagery) return null;
  return { color: imagery.veil, opacity: 1 - imagery.brightnessMax * (1 - imagery.veilOpacity) };
}

/** The map's picture in each theme. */
export const mapPictures = {
  dark: FIELD_PICTURE,
  light: FIELD_PICTURE,
  red: RED_LIGHT_PICTURE,
} as const satisfies Record<ThemeName, MapPicture>;

const light = lightTheme.colors;

/**
 * Light paper's picture (Hunt Topo): the field picture with daylight's ink on its white halo and
 * backing, so the footer on paper is a light plate, never a dark one.
 */
const LIGHT_PAPER_PICTURE: MapPicture = {
  ...FIELD_PICTURE,
  text: light.text,
  halo: light.plate,
  quiet: light.textSecondary,
  backing: withAlpha(light.plate, MAP_BACKING_ALPHA),
};

/**
 * The map's picture on each basemap style, whatever the app's theme: the footer line (the scale
 * bar, its length, their backing and the credit) draws in it on the app and the web, so a dark
 * style (Hybrid's aerial, Night Scout) always has a dark backing and halo, light paper (Topo) a
 * light one and Red light its reds (UI Director's review of #367, 2026-12-11: in the daylight
 * theme the web drew Night Scout's and Red light's scale on a light plate with white halos).
 */
export const stylePictures = {
  hybrid: FIELD_PICTURE,
  topo: LIGHT_PAPER_PICTURE,
  nightScout: FIELD_PICTURE,
  redLight: RED_LIGHT_PICTURE,
} as const satisfies Record<BasemapStyleId, MapPicture>;

/**
 * The theme of the surfaces floating over each map style (the icon stack, the pill and its
 * conditions card, the bottom sheet, Layers, Map data, a legend's head): the night styles' own,
 * whatever the page's or app's theme, so no white slab lights the screen over a night map (UI
 * Director's ruling, 2026-12-11): Red light its reds, Night Scout the dark theme's. Null where they
 * keep the page's or app's theme (Hybrid, Topo, and Aerial, which draws as Hybrid). The web sets it
 * as the surfaces' `data-theme`, the app as their `ThemeOverride`.
 */
export const styleSurfaceThemes = {
  hybrid: null,
  topo: null,
  nightScout: 'dark',
  redLight: 'red',
} as const satisfies Record<BasemapStyleId, ThemeName | null>;

/** The theme the surfaces over `style` draw in (`styleSurfaceThemes`), else the page's or app's. */
export const surfaceTheme = (style: BasemapStyleId, pageTheme: ThemeName): ThemeName =>
  styleSurfaceThemes[style] ?? pageTheme;

/**
 * The theme those surfaces show pictures of the map in (Layers' style thumbnails): red light's on
 * its own surfaces, so no bright or blue imagery sits on them; else the page's or app's, so each
 * thumbnail shows what choosing it draws (Topo's paper by day, under Night Scout's dark surfaces too).
 */
export const surfacePictureTheme = (style: BasemapStyleId, pageTheme: ThemeName): ThemeName =>
  styleSurfaceThemes[style] === 'red' ? 'red' : pageTheme;

/**
 * The club plan: the map the web admin draws from the club's own geometry (property line,
 * zones, stands) where it has no imagery. Its ground is the aerial's base tone and its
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
 * Imagery paints the site's drawn aerial stand-in (aerial.ts) shares: a field, water and pale
 * contours. They are imagery, not interface, so they are the same in both themes. The phone's
 * and the web's basemap thumbnails are real USGS tiles (packages/shared/assets/basemaps).
 */
export const basemapSwatch = {
  field: '#A39160',
  water: '#17323B',
  hybridContour: '#F1E6C0',
} as const;
