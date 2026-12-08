// Where our pre-built archives (the contours, public land) reach: the one manifest the builds
// (infra/bin/contours.ts, infra/bin/public-land.ts and their workflows), the style (through each
// archive's version: contours.ts, publicLand.ts), the map-pack builder and the layer picker read.
// Each archive stays one file on the tile host (`<prefix><version>/<file>`), whatever it covers;
// a coverage names the regions (tileRegions.ts) it is built from and the version each archive is
// uploaded under, so a wider coverage is always a new key and never a cached one changing.
//
// No imports here: contours.ts and publicLand.ts read their version from it, and the regions'
// bounds (tileRegions.ts) read the sample property, which reads maps.ts.

/** A US state as the builds read it: its name and its bounds, [west, south, east, north]. */
export type CoverageState = {
  readonly label: string;
  readonly bounds: readonly [number, number, number, number];
};

/**
 * The lower 48 states and DC by their two-letter codes (PAD-US is downloaded by state), each
 * with its bounding box in degrees, rounded outward. Each is a region (tileRegions.ts) named by
 * its label in lower case, hyphenated: `new-york`.
 */
export const LOWER_48_STATES = {
  AL: { label: 'Alabama', bounds: [-88.48, 30.14, -84.88, 35.01] },
  AZ: { label: 'Arizona', bounds: [-114.82, 31.33, -109.04, 37.01] },
  AR: { label: 'Arkansas', bounds: [-94.62, 33.0, -89.64, 36.5] },
  CA: { label: 'California', bounds: [-124.48, 32.53, -114.13, 42.01] },
  CO: { label: 'Colorado', bounds: [-109.06, 36.99, -102.04, 41.01] },
  CT: { label: 'Connecticut', bounds: [-73.73, 40.95, -71.78, 42.05] },
  DE: { label: 'Delaware', bounds: [-75.79, 38.45, -75.04, 39.84] },
  DC: { label: 'District of Columbia', bounds: [-77.12, 38.79, -76.9, 39.0] },
  FL: { label: 'Florida', bounds: [-87.64, 24.39, -79.97, 31.01] },
  GA: { label: 'Georgia', bounds: [-85.61, 30.35, -80.84, 35.01] },
  ID: { label: 'Idaho', bounds: [-117.25, 41.98, -111.04, 49.01] },
  IL: { label: 'Illinois', bounds: [-91.52, 36.97, -87.49, 42.51] },
  IN: { label: 'Indiana', bounds: [-88.1, 37.77, -84.78, 41.77] },
  IA: { label: 'Iowa', bounds: [-96.64, 40.37, -90.14, 43.51] },
  KS: { label: 'Kansas', bounds: [-102.06, 36.99, -94.58, 40.01] },
  KY: { label: 'Kentucky', bounds: [-89.58, 36.49, -81.96, 39.15] },
  LA: { label: 'Louisiana', bounds: [-94.05, 28.92, -88.81, 33.02] },
  ME: { label: 'Maine', bounds: [-71.09, 42.97, -66.94, 47.46] },
  MD: { label: 'Maryland', bounds: [-79.49, 37.91, -75.04, 39.73] },
  MA: { label: 'Massachusetts', bounds: [-73.51, 41.23, -69.92, 42.89] },
  MI: { label: 'Michigan', bounds: [-90.42, 41.69, -82.41, 48.31] },
  MN: { label: 'Minnesota', bounds: [-97.24, 43.49, -89.49, 49.39] },
  MS: { label: 'Mississippi', bounds: [-91.66, 30.17, -88.09, 35.01] },
  MO: { label: 'Missouri', bounds: [-95.78, 35.99, -89.09, 40.62] },
  MT: { label: 'Montana', bounds: [-116.05, 44.35, -104.03, 49.01] },
  NE: { label: 'Nebraska', bounds: [-104.06, 39.99, -95.3, 43.01] },
  NV: { label: 'Nevada', bounds: [-120.01, 35.0, -114.03, 42.01] },
  NH: { label: 'New Hampshire', bounds: [-72.56, 42.69, -70.6, 45.31] },
  NJ: { label: 'New Jersey', bounds: [-75.57, 38.92, -73.88, 41.36] },
  NM: { label: 'New Mexico', bounds: [-109.06, 31.33, -103.0, 37.01] },
  NY: { label: 'New York', bounds: [-79.77, 40.49, -71.85, 45.02] },
  NC: { label: 'North Carolina', bounds: [-84.33, 33.84, -75.45, 36.59] },
  ND: { label: 'North Dakota', bounds: [-104.06, 45.93, -96.55, 49.01] },
  OH: { label: 'Ohio', bounds: [-84.83, 38.4, -80.51, 41.98] },
  OK: { label: 'Oklahoma', bounds: [-103.01, 33.61, -94.43, 37.01] },
  OR: { label: 'Oregon', bounds: [-124.57, 41.99, -116.46, 46.3] },
  PA: { label: 'Pennsylvania', bounds: [-80.53, 39.71, -74.68, 42.27] },
  RI: { label: 'Rhode Island', bounds: [-71.91, 41.14, -71.11, 42.02] },
  SC: { label: 'South Carolina', bounds: [-83.36, 32.03, -78.54, 35.22] },
  SD: { label: 'South Dakota', bounds: [-104.06, 42.47, -96.43, 45.95] },
  TN: { label: 'Tennessee', bounds: [-90.32, 34.98, -81.64, 36.68] },
  TX: { label: 'Texas', bounds: [-106.65, 25.83, -93.5, 36.51] },
  UT: { label: 'Utah', bounds: [-114.06, 36.99, -109.04, 42.01] },
  VT: { label: 'Vermont', bounds: [-73.44, 42.72, -71.46, 45.02] },
  VA: { label: 'Virginia', bounds: [-83.68, 36.54, -75.16, 39.47] },
  WA: { label: 'Washington', bounds: [-124.85, 45.54, -116.91, 49.01] },
  WV: { label: 'West Virginia', bounds: [-82.65, 37.2, -77.71, 40.64] },
  WI: { label: 'Wisconsin', bounds: [-92.89, 42.49, -86.24, 47.31] },
  WY: { label: 'Wyoming', bounds: [-111.06, 40.99, -104.05, 45.01] },
} as const satisfies Record<string, CoverageState>;
export type CoverageStateCode = keyof typeof LOWER_48_STATES;

/** A state's region id: its label in lower case, hyphenated (`new-york`). */
export const stateRegionId = (code: CoverageStateCode): string =>
  LOWER_48_STATES[code].label.toLowerCase().replace(/ /g, '-');

/** The dev clubs' region (the sample property and its pack's ground, in Illinois). */
export const DEV_CLUBS_REGION = 'dev-clubs';

/**
 * What a set of archives covers: its regions, built in this order (the first are built first),
 * and the version each archive is uploaded under (a new coverage is a new version).
 */
export type TileCoverage = {
  readonly label: string;
  readonly regions: readonly string[];
  readonly versions: { readonly contours: string; readonly publicLand: string };
};

export const TILE_COVERAGES = {
  /** Alabama and the dev clubs (free: pennies a year in S3). */
  starter: {
    label: 'Alabama and the dev clubs',
    regions: [stateRegionId('AL'), DEV_CLUBS_REGION],
    versions: { contours: '2026-12-06', publicLand: '2026-12-06' },
  },
  /**
   * The lower 48 states and DC, Alabama and the dev clubs first (about 4,200 contour cells in 66 blocks:
   * infra/README.md "Contours" has the time and the S3 cost, awaiting the owner's OK).
   */
  lower48: {
    label: 'The lower 48 states',
    regions: [
      stateRegionId('AL'),
      DEV_CLUBS_REGION,
      ...(Object.keys(LOWER_48_STATES) as CoverageStateCode[])
        .filter((code) => code !== 'AL')
        .map(stateRegionId),
    ],
    versions: { contours: '2026-12-08-lower48', publicLand: '2026-12-08-lower48' },
  },
} as const satisfies Record<string, TileCoverage>;

/**
 * The coverage the style, the map-pack builder and the builds use. Going national is this one
 * line: `TILE_COVERAGES.lower48`. Merging it points the maps at the new versions; the Contours
 * and Public land workflows (on the push while their push trigger is on, else Run workflow) find
 * those archives missing and build them, and the layer picker says "Not available yet" until
 * they are up.
 */
export const TILE_COVERAGE: TileCoverage = TILE_COVERAGES.starter;
