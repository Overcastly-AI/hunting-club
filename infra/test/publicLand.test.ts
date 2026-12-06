// The public land build's plan (src/publicLand/plan.ts) and what the archive builds share
// (src/tileBuild): the regions, the PAD-US downloads, the GDAL and tippecanoe arguments and the
// upload target. The commands themselves run in the Public land workflow.
import {
  CONTOUR_ARCHIVE,
  HOSTED_ARCHIVES,
  hostedArchiveKey,
  MAP_PACK_OBJECT,
  PUBLIC_LAND,
  PUBLIC_LAND_ARCHIVE,
  PUBLIC_LAND_FIELDS,
} from '@huntclub/shared';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { tileBucketName, tileUploadRoleName } from '../config';
import { dev } from '../config/dev';
import {
  ogrArgs,
  padusStateLayer,
  padusStateUrl,
  stateExtracts,
  tippecanoeArgs,
} from '../src/publicLand/plan';
import { regionsNamed, TILE_REGIONS } from '../src/tileBuild/regions';
import { uploadTarget } from '../src/tileBuild/cli';

describe('the regions', () => {
  it('are Alabama and the dev clubs (the sample property, in Illinois), for every archive', () => {
    expect(Object.keys(TILE_REGIONS)).toEqual(['alabama', 'dev-clubs']);
    expect(TILE_REGIONS['dev-clubs']).toMatchObject({ bounds: SAMPLE_PACK.bounds, states: ['IL'] });
    expect(() => regionsNamed(['atlantis'])).toThrow('unknown region atlantis');
  });
});

describe('the PAD-US downloads', () => {
  it("read each state's official 4.1 zip once, within the regions that read it", () => {
    expect(stateExtracts(['alabama', 'dev-clubs'])).toEqual([
      { state: 'AL', bounds: TILE_REGIONS.alabama!.bounds },
      { state: 'IL', bounds: SAMPLE_PACK.bounds },
    ]);
    expect(padusStateUrl('AL')).toBe(
      'https://www.sciencebase.gov/catalog/file/get/6759abcfd34edfeb8710a004?name=PADUS4_1_State_AL_GDB_KMZ.zip',
    );
    expect(padusStateLayer('AL')).toEqual({
      gdb: 'PADUS4_1_StateAL.gdb',
      layer: 'PADUS4_1Fee_State_AL',
    });
  });

  it('keep the fee lands and only the fields the legend needs, in degrees', () => {
    const args = ogrArgs({ state: 'AL', bounds: [-86, 33, -85, 34] });
    expect(args.slice(0, 4)).toEqual(['-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326']);
    expect(args.slice(args.indexOf('-spat'), args.indexOf('-spat') + 7)).toEqual([
      '-spat',
      '-86',
      '33',
      '-85',
      '34',
      '-spat_srs',
      'EPSG:4326',
    ]);
    expect(args[args.indexOf('-select') + 1]).toBe('Mang_Type,Mang_Name,Pub_Access,Des_Tp,Unit_Nm');
    expect(Object.values(PUBLIC_LAND_FIELDS)).toHaveLength(5);
    expect(args).toContain('-makevalid');
    expect(args.slice(-3)).toEqual([
      'AL.geojsonl',
      '/vsizip/AL.zip/PADUS4_1_StateAL.gdb',
      'PADUS4_1Fee_State_AL',
    ]);
  });
});

describe('tippecanoe', () => {
  it("tiles every state into one public_land layer at the archive's zooms", () => {
    const args = tippecanoeArgs(['AL.geojsonl', 'IL.geojsonl'], 'out.pmtiles');
    expect(args.slice(0, 2)).toEqual(['-o', 'out.pmtiles']);
    expect(args[args.indexOf('-l') + 1]).toBe(PUBLIC_LAND.sourceLayer);
    expect(args).toContain(`-Z${PUBLIC_LAND.minTileZoom}`);
    expect(args).toContain(`-z${PUBLIC_LAND.maxTileZoom}`);
    expect(args).toContain('--detect-shared-borders');
    expect(args[args.indexOf('-A') + 1]).toBe(PUBLIC_LAND.attribution);
    expect(args.slice(-2)).toEqual(['AL.geojsonl', 'IL.geojsonl']);
  });
});

describe('the upload', () => {
  it.each(HOSTED_ARCHIVES.map((a) => [a.prefix, a] as const))(
    '%s goes to the tile bucket under its version, with the one upload role',
    (_, archive) => {
      const lines = Object.fromEntries(
        uploadTarget(archive, 'dev', 'v9')
          .split('\n')
          .map((l) => l.split(/=(.*)/s).slice(0, 2)),
      );
      expect(lines).toEqual({
        bucket: tileBucketName(dev),
        key: hostedArchiveKey(archive, 'v9'),
        version: 'v9',
        role: `arn:aws:iam::${dev.account}:role/${tileUploadRoleName(dev)}`,
        content_type: MAP_PACK_OBJECT.contentType,
        cache_control: MAP_PACK_OBJECT.cacheControl,
      });
    },
  );

  it('defaults to the version the style reads', () => {
    expect(uploadTarget(PUBLIC_LAND_ARCHIVE, 'dev')).toContain(
      `key=public-land/${PUBLIC_LAND.version}/public-land.pmtiles`,
    );
    expect(uploadTarget(CONTOUR_ARCHIVE, 'dev')).toContain(`version=${CONTOUR_ARCHIVE.version}`);
  });
});
