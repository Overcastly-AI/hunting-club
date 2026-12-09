import { RED, RED_LIGHT_IMAGERY, RED_LIGHT_NAME } from './redLight';

export { THEME_NAMES, type ThemeName } from './themeNames';

/**
 * The basemap styles' own colours (the UI Director's MapLibre brief, 2026-12-05; the style
 * builders are in @huntclub/shared mapStyle.ts): what the map paints its ground, water, roads,
 * trails, boundaries, shading and place names in. Imagery, not interface, like `publicLand`: a
 * style is chosen by the theme (Topo in daylight, Night Scout in the dark theme, Night Scout in
 * red light's reds), never recoloured by it.
 *
 * - Hunt Hybrid: the USGS aerial with a slight contrast lift and a subtle shading, cream roads
 *   on dark casings, dashed tan trails, blue creeks, a green park edge and white names on dark halos
 *   that read in sun.
 * - Hunt Topo: parchment paper, sage-olive timber and national forests, blue water, a light
 *   warm-brown shading that lets the sage read, white roads on tan
 *   casings and dashed brown trails, dark names on paper halos.
 * - Night Scout: the same drawing in deep green with dark sage-olive timber, deep shading over a
 *   dim elevation grain (so flat ground is never a void), warm-white names on black.
 * - Red light (the app's #232 theme): Night Scout in red light's own reds, so nothing on the map
 *   is bright, blue or green before dawn.
 *
 * Every name is held to 4.5:1 on its halo (scripts/__tests__/basemaps.test.ts).
 */
export const BASEMAP_STYLE_IDS = ['hybrid', 'topo', 'nightScout', 'redLight'] as const;
export type BasemapStyleId = (typeof BASEMAP_STYLE_IDS)[number];

/** A line drawn over a wider casing (roads). */
export interface CasedLine {
  readonly line: string;
  readonly casing: string;
}

export interface BasemapPalette {
  /** The style's name, as the Info sheet and the thumbnails say it. */
  readonly name: string;
  /** Light paper: the club's zones draw their halo whole (`zoneOutline.onLight`). */
  readonly light: boolean;
  /** The ground under everything (the paper, or what shows before the aerial loads). */
  readonly ground: string;
  /** The aerial's paint: a slight lift so it is never muddy (null where none is drawn). */
  readonly imagery: { readonly contrast: number; readonly saturation: number } | null;
  /** Timber and grass on the paper (none over the aerial: the photo shows them). */
  readonly cover: {
    readonly wood: string;
    readonly grass: string;
    readonly opacity: number;
  } | null;
  /**
   * The hillshade from the elevation tiles: its shadow and accent, the light on the slopes facing
   * the northwest at `highlightAlpha` (low over the aerial, so the photo is never washed out), and
   * how strong it is: the reference sheet's strength (contact-sheet.png), on by default in every
   * preset (UI Director's review, 2026-12-06: Hybrid's 0.3 barely showed, Night Scout was flat).
   * `grain`: the opacity of the elevation tiles drawn grey under the shading, a dim texture over
   * flat ground where the shading shows nothing (null: none).
   */
  readonly shade: {
    readonly shadow: string;
    readonly highlight: string;
    readonly highlightAlpha: number;
    readonly accent: string;
    readonly exaggeration: number;
    readonly grain: number | null;
  };
  readonly water: { readonly fill: string; readonly line: string; readonly label: string };
  /** Highways and main roads, then every other road, each over its casing. */
  readonly roads: { readonly major: CasedLine; readonly minor: CasedLine };
  /** Tracks (4WD and logging roads) and trails, dashed. */
  readonly trail: { readonly track: string; readonly path: string };
  /**
   * The edge of a park or forest as OpenStreetMap maps it: a hint where public ground may be,
   * never the public land layer (that is PAD-US, `publicLand`).
   */
  readonly parkEdge: string;
  /** State and county lines. */
  readonly boundary: string;
  /** Place, road, peak and point names, on their halo. */
  readonly label: { readonly text: string; readonly halo: string };
  /**
   * The contours' minor (40 ft, 20 ft close in) and index (200 ft, 100 ft close in) lines and
   * their elevation labels, drawn from the pre-built contour tiles (@huntclub/shared contours.ts):
   * Hybrid's cream and gold, Topo's warm browns, Night Scout's dim amber minor and brighter index.
   */
  readonly contour: { readonly minor: string; readonly index: string; readonly label: string };
  /**
   * The club's zones on this style, where the theme's own (`mapPictures[...].zone`, a light band
   * for the aerial and Topo's paper) would read as a light map's: Night Scout's lighter violet
   * on a dark band (UI review 2026-12-08). Null: the theme's own.
   */
  readonly zone: { readonly color: string; readonly halo: string } | null;
  /**
   * How strongly the club's property line draws on this style (its stroke's and casing's
   * opacity), where the hi-vis line at full strength glares over a dark style: Night Scout's,
   * about 40% dimmer (UI review 2026-12-09). Null: full strength.
   */
  readonly propertyLine: { readonly opacity: number } | null;
  /**
   * How a club map pack (the USGS Topo raster saved for offline use, drawn right over the paper
   * where it covers the map: at property zoom, the whole picture) is painted on a dark paper
   * style: turned to a night picture (MapLibre's raster brightness range reversed, `brightnessMin`
   * over `brightnessMax`, so white paper goes near black and the pack's own lines and names go
   * dim light; hues turned back by `hueRotate` so timber stays green, `saturation` its strength).
   * Without it the pack drew as daylight Topo over Night Scout's ground (UAT 2026-12-09). Null:
   * the aerial's lift (`hybrid.imagery`), as on Hunt Topo.
   */
  readonly pack: {
    readonly brightnessMin: number;
    readonly brightnessMax: number;
    readonly hueRotate: number;
    readonly saturation: number;
  } | null;
  /**
   * Red light's paint for imagery (the aerial, public land, a club pack): greyed and dimmed under
   * a deep red veil (`RED_LIGHT_IMAGERY`), drawn over the imagery and the shading, under every
   * line and name. Null where imagery is drawn as it is.
   */
  readonly veil: typeof RED_LIGHT_IMAGERY | null;
  /**
   * The sky and the haze on the far ground while the map is tilted to 3D (mapStyle.ts `TILT`):
   * a pale hazy blue over a warm horizon, the distant ridges fading into it like a hazy
   * morning over the hardwoods. Null on a style that never tilts (only the aerial does).
   */
  readonly sky: {
    readonly sky: string;
    readonly horizon: string;
    readonly fog: string;
  } | null;
}

/** Night Scout's halo under its names and its zones' dashes: near black, so they read on its dark paper. */
const NIGHT_SCOUT_HALO = '#0A0C08';

export const basemapPalettes = {
  hybrid: {
    name: 'Hunt Hybrid',
    light: false,
    ground: '#3B3A2D',
    imagery: { contrast: 0.12, saturation: 0.08 },
    cover: null,
    shade: {
      shadow: '#1A1208',
      highlight: '#FFF6E0',
      highlightAlpha: 0.18,
      accent: '#2A2114',
      exaggeration: 0.6,
      grain: null,
    },
    water: { fill: '#2F5F7A', line: '#62A6DC', label: '#CFE6F5' },
    roads: {
      major: { line: '#F7DC96', casing: '#2B2418' },
      minor: { line: '#F2E8CC', casing: '#1C1A14' },
    },
    trail: { track: '#EBD9A6', path: '#EBD9A6' },
    parkEdge: '#7FDB6A',
    boundary: '#E9E2CC',
    label: { text: '#FFFFFF', halo: '#17150F' },
    contour: { minor: '#F1E6C0', index: '#F4C661', label: '#FFF2C8' },
    zone: null,
    propertyLine: null,
    pack: null,
    veil: null,
    sky: { sky: '#8FAFC4', horizon: '#DCD6C2', fog: '#B7B4A2' },
  },
  topo: {
    name: 'Hunt Topo',
    light: true,
    ground: '#E8E5D2',
    imagery: null,
    // Greener woods and fields than the tan paper (UI review 2026-12-08, one step more
    // 2026-12-09), still muted.
    cover: { wood: '#84AD68', grass: '#C3D99D', opacity: 0.8 },
    shade: {
      shadow: '#8A7A5C',
      highlight: '#FFFDF2',
      highlightAlpha: 0.7,
      accent: '#94805E',
      exaggeration: 0.6,
      grain: null,
    },
    water: { fill: '#A9CCE0', line: '#4E8FC2', label: '#2F6593' },
    roads: {
      major: { line: '#F6DB9C', casing: '#B8955A' },
      minor: { line: '#FFFFFF', casing: '#BCA77C' },
    },
    trail: { track: '#8D6A3F', path: '#7D5A33' },
    parkEdge: '#5E8F3C',
    boundary: '#8C7F96',
    label: { text: '#2E2A20', halo: '#F5F2E4' },
    contour: { minor: '#B08A5C', index: '#8A6230', label: '#6E4C22' },
    zone: null,
    propertyLine: null,
    pack: null,
    veil: null,
    sky: null,
  },
  nightScout: {
    name: 'Night Scout',
    light: false,
    ground: '#232B20',
    imagery: null,
    cover: { wood: '#334029', grass: '#29321F', opacity: 0.9 },
    shade: {
      shadow: '#000000',
      highlight: '#9AA77F',
      highlightAlpha: 0.5,
      accent: '#000000',
      exaggeration: 0.95,
      grain: 0.06,
    },
    water: { fill: '#1B313B', line: '#4F8DB5', label: '#8FB9D6' },
    roads: {
      major: { line: '#B39866', casing: '#0D100B' },
      minor: { line: '#A3A398', casing: '#0D100B' },
    },
    trail: { track: '#A8936A', path: '#A8936A' },
    parkEdge: '#5F9A47',
    boundary: '#7D7868',
    label: { text: '#EFE7D2', halo: NIGHT_SCOUT_HALO },
    contour: { minor: '#6E5526', index: '#D9A64A', label: '#E8BE6A' },
    zone: { color: '#A47CF0', halo: NIGHT_SCOUT_HALO },
    propertyLine: { opacity: 0.6 },
    // White paper to about #1F (under the ground), black to #6B: a dark, low-glare picture whose
    // timber reads a touch lighter than the clearings, as on Night Scout's own paper.
    pack: { brightnessMin: 0.42, brightnessMax: 0.12, hueRotate: 180, saturation: 0.3 },
    veil: null,
    sky: null,
  },
  redLight: {
    name: RED_LIGHT_NAME,
    light: false,
    ground: RED.canvas,
    imagery: null,
    cover: { wood: RED.tint, grass: RED.deep, opacity: 0.9 },
    shade: {
      shadow: '#000000',
      highlight: RED.tint,
      highlightAlpha: 0.5,
      accent: '#000000',
      exaggeration: 0.55,
      grain: null,
    },
    water: { fill: RED.tint, line: RED.line, label: RED.quiet },
    roads: {
      major: { line: RED.quiet, casing: RED.canvas },
      minor: { line: RED.line, casing: RED.canvas },
    },
    trail: { track: RED.line, path: RED.line },
    parkEdge: RED.line,
    boundary: RED.line,
    label: { text: RED.ink, halo: RED.canvas },
    contour: { minor: RED.contourMinor, index: RED.line, label: RED.quiet },
    zone: null,
    propertyLine: null,
    pack: null,
    veil: RED_LIGHT_IMAGERY,
    sky: null,
  },
} as const satisfies Record<BasemapStyleId, BasemapPalette>;

/** A style's names in pixels: never under the map's 13 px (docs/DESIGN.md "Type"). */
export const basemapText = {
  /** Points, peaks, roads, water and small places. */
  min: 13,
  /** Towns. */
  town: 15,
  /** Cities. */
  city: 17,
  /** The halo around every name, px. */
  halo: 1.6,
} as const;
