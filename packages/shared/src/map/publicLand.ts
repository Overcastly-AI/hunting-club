// Public land (the UI Director's request, 2026-12-06): USGS PAD-US fee lands as our own vector
// tiles, one PMTiles archive on the tile host like the contours, in place of the live ArcGIS
// export (edits.nationalmap.gov, which fails CORS in Chromium). Built from the official PAD-US
// state downloads by GDAL's ogr2ogr and tippecanoe (infra/bin/public-land.ts and
// .github/workflows/public-land.yml), drawn by the style (mapStyle.ts) in the legend's classes,
// and cut into each club's map pack. The one source for the build, the pack builder and the style.

import { APP_NAME } from '../app';
import { PUBLIC_LAND_CLASSES, type PublicLandClass } from '@huntclub/design/publicLand';

import { TILE_COVERAGE } from '../tiles/tileCoverage';
import { hostedArchiveUrl, PUBLIC_LAND_PREFIX, type HostedArchive } from '../tiles/tileOrigin';

/** PAD-US's own field names (its Fee layer), the only attributes the archive keeps. */
export const PUBLIC_LAND_FIELDS = {
  /** Manager type (FED, STAT, LOC, ...): the legend's class. */
  managerType: 'Mang_Type',
  /** Manager name (USFS, BLM, SDNR, ...). */
  managerName: 'Mang_Name',
  /** Public access: OA open, RA restricted, XA closed, UK unknown. */
  access: 'Pub_Access',
  /** Designation type (NF national forest, SP state park, ...). */
  designation: 'Des_Tp',
  /** The unit's name (Talladega National Forest). */
  unitName: 'Unit_Nm',
} as const;

/**
 * The PAD-US release the archive is built from (the build's downloads: infra/src/publicLand). 4.0,
 * not 4.1 (2026-12-08): ScienceBase moved the 4.1 files behind its new file manager, which has no
 * public direct link; the 4.0 state downloads still have one. Upgrading is a later change here.
 */
export const PADUS_RELEASE = {
  name: 'PAD-US 4.0',
  /** The release in its file and layer names (`PADUS4_0_State_AL_GDB.zip`). */
  fileCode: '4_0',
  /** ScienceBase's item of the release's state downloads (one zip per state). */
  stateItem: '652d4f80d34e44db0e2ee45c',
  /** Published on ScienceBase (the item's Publication Date), as the layer's Info says it. */
  published: 'April 2024',
  /** The data release (USGS, public domain). */
  doi: 'https://doi.org/10.5066/P96WBCHS',
} as const;

export const PUBLIC_LAND = {
  /** The archive's vector layer. */
  sourceLayer: 'public_land',
  /**
   * The archive's tile zooms (512 px vector tiles, so map zoom = tile zoom): from a few states
   * at a time to about a metre in a tile's grid; the map overzooms the deepest.
   */
  minTileZoom: 6,
  maxTileZoom: 13,
  /**
   * The hosted build the style reads (`PUBLIC_LAND_ARCHIVE`): the coverage's (tileCoverage.ts),
   * so a wider coverage or a new build is a new version.
   */
  version: TILE_COVERAGE.versions.publicLand,
  attribution: `U.S. Geological Survey (USGS) Gap Analysis Project (GAP), Protected Areas Database of the United States (${PADUS_RELEASE.name}): U.S. Geological Survey data release; fee lands tiled by ${APP_NAME}.`,
} as const;

/** The hosted archive: `public-land/<version>/public-land.pmtiles`. */
export const PUBLIC_LAND_ARCHIVE: HostedArchive = {
  prefix: PUBLIC_LAND_PREFIX,
  file: 'public-land.pmtiles',
  version: PUBLIC_LAND.version,
};

/** The hosted archive's URL on the tile host. */
export const PUBLIC_LAND_ARCHIVE_URL: string = hostedArchiveUrl(PUBLIC_LAND_ARCHIVE);

/**
 * Public land's classes as PAD-US files them: the manager types (its `Mang_Type` domain, read
 * 2026-12-05) each class draws, and the class's name in the legend. Anything not listed (joint,
 * unknown, and any type PAD-US adds later) is `other`.
 */
export const PUBLIC_LAND_MANAGERS: Record<
  PublicLandClass,
  { label: string; managerTypes: readonly string[] }
> = {
  federal: { label: 'Federal', managerTypes: ['FED'] },
  state: { label: 'State or territory', managerTypes: ['STAT', 'TERR'] },
  local: { label: 'County, city or district', managerTypes: ['LOC', 'DIST'] },
  tribal: { label: 'Tribal', managerTypes: ['TRIB'] },
  conservation: { label: 'Conservation group or private', managerTypes: ['NGO', 'PVT'] },
  other: { label: 'Joint, other or unknown', managerTypes: [] },
};

/** The class a PAD-US manager type is drawn in (`other` for any type not listed). */
export const publicLandClassOf = (managerType: string): PublicLandClass =>
  PUBLIC_LAND_CLASSES.find((id) => PUBLIC_LAND_MANAGERS[id].managerTypes.includes(managerType)) ??
  'other';
