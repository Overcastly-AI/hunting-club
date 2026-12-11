// Red light's base reds and its paint for imagery: self-contained (no imports), so the basemap
// palettes (basemaps.ts), which @huntclub/shared's style builder reads, share them with the red
// theme (theme.ts) from one source.

/** Red light values that more than one token uses: every one a red, none bright, none blue. */
export const RED = {
  canvas: '#060101',
  plate: '#0E0303',
  ink: '#FF4A36',
  quiet: '#F2301E',
  blaze: '#FF3322',
  line: '#C42A1E',
  deep: '#120202',
  tint: '#1F0605',
  // A step up from the plate: raised fills (a table head, the selected row) and the tooltip.
  raised: '#170505',
  // Red light's minor contours: brighter than the wood they cross (`tint`), dimmer than the
  // index lines (`line`), so the 40 ft lines read at night without lighting the screen (UI review
  // 2026-12-08). Also its hairlines (`borderSubtle`): the dark red dividers on the surfaces over
  // its map (UI Director's ruling, 2026-12-11).
  ember: '#5C1610',
} as const;

/**
 * The map's imagery in red light (MapLibre raster paint, then a veil): grey, no brighter than
 * `brightnessMax` of white, under a deep red veil at `veilOpacity`, so no aerial or Topo paper
 * lights the screen up and nothing on it stays blue or green. The veil is drawn over the
 * basemaps and public land, under the club's lines and every mark.
 */
export const RED_LIGHT_IMAGERY = {
  saturation: -1,
  brightnessMax: 0.36,
  veil: '#3D0000',
  veilOpacity: 0.5,
} as const;

/** Red light's name: the app's theme choice, and the map style drawn in its reds. */
export const RED_LIGHT_NAME = 'Red light';
