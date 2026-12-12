// The public land build's plan (the UI Director's request, 2026-12-06): which official PAD-US
// downloads to read, how GDAL's ogr2ogr keeps the fee lands and the legend's fields, and how
// tippecanoe tiles them into one archive. Pure functions, tested; the commands run in
// bin/public-land.ts (on the Public land workflow's runner, or a workstation with GDAL and
// tippecanoe from apt).
//
// PAD-US (USGS Gap Analysis Project, public domain) is published by state on ScienceBase: one zip
// per state holding a file geodatabase, read in place through GDAL's /vsizip/. Only the Fee layer
// (land owned in fee: what the map shades) is read, within each region's bounds.
import { PADUS_RELEASE, PUBLIC_LAND, PUBLIC_LAND_FIELDS, type Bounds } from '@huntclub/shared';
import { APP_NAME } from '@huntclub/shared/app';
import { regionsNamed } from '@huntclub/shared/tileRegions';

/**
 * A state's official PAD-US download (PADUS_RELEASE in @huntclub/shared): a zip of its
 * geodatabase, at ScienceBase's direct file address.
 */
export const padusStateUrl = (state: string): string =>
  `https://www.sciencebase.gov/catalog/file/get/${PADUS_RELEASE.stateItem}?name=PADUS${PADUS_RELEASE.fileCode}_State_${state}_GDB.zip`;

/** The geodatabase inside a state's zip, and its fee lands' layer. */
export const padusStateLayer = (state: string) => ({
  gdb: `PADUS${PADUS_RELEASE.fileCode}_State${state}.gdb`,
  layer: `PADUS${PADUS_RELEASE.fileCode}Fee_State_${state}`,
});

/** One state's part of a build: the state and the bounds of the regions that read it. */
export type StateExtract = { state: string; bounds: Bounds };

/** The states named regions read, each once, within the bounds of every region reading it. */
export function stateExtracts(names: readonly string[]): StateExtract[] {
  const byState = new Map<string, Bounds>();
  for (const region of regionsNamed(names))
    for (const state of region.states) {
      const [w, s, e, n] = region.bounds;
      const had = byState.get(state);
      byState.set(
        state,
        had
          ? [Math.min(had[0], w), Math.min(had[1], s), Math.max(had[2], e), Math.max(had[3], n)]
          : [w, s, e, n],
      );
    }
  return [...byState].map(([state, bounds]) => ({ state, bounds }));
}

/** A state's zip and its line-delimited GeoJSON, in the work folder. */
export const stateFiles = (state: string) => ({
  zip: `${state}.zip`,
  geojson: `${state}.geojsonl`,
});

/**
 * ogr2ogr's arguments for one state (run in the work folder): its fee lands within `bounds`, in
 * degrees, with only the legend's fields (PUBLIC_LAND_FIELDS), valid multipolygons, as
 * GeoJSONSeq for tippecanoe.
 */
export function ogrArgs(extract: StateExtract): string[] {
  const { gdb, layer } = padusStateLayer(extract.state);
  const files = stateFiles(extract.state);
  return [
    ...['-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326'],
    ...['-spat', ...extract.bounds.map(String), '-spat_srs', 'EPSG:4326'],
    ...['-select', Object.values(PUBLIC_LAND_FIELDS).join(',')],
    ...['-nlt', 'MULTIPOLYGON', '-makevalid'],
    ...['-lco', 'COORDINATE_PRECISION=6'],
    files.geojson,
    `/vsizip/${files.zip}/${gdb}`,
    layer,
  ];
}

/**
 * tippecanoe's arguments: every state's parcels into one `public_land` layer at PUBLIC_LAND's
 * zooms. Shared edges stay shared through simplification; far out, where a tile would overflow,
 * the densest small parcels go first; at the deepest zoom every parcel is kept.
 */
export function tippecanoeArgs(inputs: readonly string[], output: string): string[] {
  return [
    ...['-o', output, '--force', '--quiet', '-l', PUBLIC_LAND.sourceLayer],
    `-Z${PUBLIC_LAND.minTileZoom}`,
    `-z${PUBLIC_LAND.maxTileZoom}`,
    '--detect-shared-borders',
    '--drop-densest-as-needed',
    '--simplification=2',
    ...['-n', `${APP_NAME} public land`, '-A', PUBLIC_LAND.attribution],
    ...inputs,
  ];
}
