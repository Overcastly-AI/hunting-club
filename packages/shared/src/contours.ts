// The pre-built contours (owner decision 2026-12-06): lines from the AWS Terrain Tiles (Tilezen
// Terrarium) elevation, drawn by GDAL's gdal_contour and tiled by tippecanoe into one vector
// PMTiles archive (infra/bin/contours.ts and .github/workflows/contours.yml), hosted on the tile
// host and cut into each club's map pack. The one source for the build, the map-pack builder
// and the style (mapStyle.ts).

import { CONTOURS_PREFIX, TILE_HOST } from './tileHost';

/** Metres to feet. */
export const FEET_PER_METRE = 3.28084;

/**
 * The lines and how the map draws them: 40 ft minor and 200 ft index lines, 20 ft and 100 ft
 * from map zoom 15 (`closeZoom`), labelled on the index lines as 2,200'.
 */
export const CONTOURS = {
  /** The archive's vector layer. */
  sourceLayer: 'contour',
  /** Each line's elevation in whole feet. */
  field: 'ele_ft',
  /** The finest interval the archive holds, ft (gdal_contour's `-i`). */
  interval: 20,
  intervals: {
    far: { minor: 40, index: 200 },
    close: { minor: 20, index: 100 },
  },
  /** The map zoom from which the close-in intervals draw. */
  closeZoom: 15,
  /** The archive's tile zooms; the map overzooms the deepest. */
  minTileZoom: 10,
  maxTileZoom: 14,
  /**
   * Which lines each tile zoom keeps (smaller tiles high up): from tile zoom `from`, every line
   * at a multiple of `every` ft. The map never draws a line its tiles leave out.
   */
  tileSteps: [
    { from: 10, every: 200 },
    { from: 12, every: 40 },
    { from: 14, every: 20 },
  ],
  /** The elevation's tile zoom the lines are drawn from (about 8 m a pixel in Alabama). */
  demZoom: 14,
  /** The hosted build the style reads (`contourArchiveKey`): a new build is a new version. */
  version: '2026-12-06',
  credit: 'Contours from Tilezen',
  attribution:
    'Contours drawn by Hunt Club Mesh from the AWS Terrain Tiles (Mapzen, Tilezen; in the United States, USGS 3DEP).',
} as const;

/** The tile zoom from which a line at `eleFt` is in the archive (null: never; not a 20 ft line). */
export function contourMinTileZoom(eleFt: number): number | null {
  if (eleFt % CONTOURS.interval !== 0) return null;
  return CONTOURS.tileSteps.find((step) => eleFt % step.every === 0)?.from ?? null;
}

/** The hosted archive's key in the tile bucket, and its path on the tile host. */
export const contourArchiveKey = (version: string = CONTOURS.version): string =>
  `${CONTOURS_PREFIX}${version}/contours.pmtiles`;

/** The hosted archive (null without a tile host: no contours). */
export const CONTOUR_ARCHIVE_URL: string | null = TILE_HOST
  ? `${TILE_HOST}/${contourArchiveKey()}`
  : null;

/**
 * A club map pack's contour extract, beside its archive: `packs/<clubId>/<packId>.contours.pmtiles`
 * (the builder cuts it from the hosted archive; the phone saves it with the pack).
 */
export const contourPackKey = (packKey: string): string =>
  packKey.replace(/\.pmtiles$/, '.contours.pmtiles');
