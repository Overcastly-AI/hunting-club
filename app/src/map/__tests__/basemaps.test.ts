// The app's map style: the shared style catalog (its own tests are in @huntclub/shared
// mapStyle.test.ts), with the club's downloaded map pack read straight from the phone's file.
import { File, Paths } from 'expo-file-system';

import { basemapPalettes } from '@huntclub/design';
import {
  buildMapStyle,
  chooseBasemap,
  clubPackSource,
  CONTOUR_ARCHIVE,
  PACK_EXTRACT_SOURCE,
  packExtractSource,
  PUBLIC_LAND_ARCHIVE,
  DEFAULT_LAYER_CHOICES,
  switchOverlay,
  serviceCredit,
} from '@huntclub/shared';

import { clubMapPackFile, clubPackExtractFile } from '../../club/mapPackFiles';
import { localClubPackFixture, onBasemap } from '../../test-utils/mapFixtures';
import {
  CLUB_PACK_SOURCE,
  BASEMAPS,
  basemapStyle,
  mapStyle,
  type BasemapLayerId,
} from '../basemaps';
import { clubMapLayers } from '../clubGround';

const pack = {
  packId: 'p1',
  bounds: [-94.1, 45.9, -93.9, 46.1] as [number, number, number, number],
  minZoom: 10,
  maxZoom: 16,
  extracts: [],
};

it('draws the shared style: Hunt Hybrid by default, in the dark theme unless told', () => {
  expect(basemapStyle('hybrid')).toEqual(
    buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark', tileHost: null }),
  );
  expect(basemapStyle('topo', undefined, 'light').name).toBe('Hunt Topo');
  // Red light is its own style, named as the picker lists it.
  expect(basemapStyle('topo', undefined, 'red').name).toBe(basemapPalettes.redLight.name);
  const choices = switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'), 'water', true);
  expect(mapStyle(choices, undefined, 'light')).toEqual(
    buildMapStyle(choices, { theme: 'light', tileHost: null }),
  );
});

it('reads the club pack from the PMTiles file on the phone, right above the base', () => {
  const style = basemapStyle('hybrid', onBasemap(pack));
  // Found by its pack id in today's documents folder (iOS moves it when the app is updated).
  const file = clubMapPackFile('p1').uri;
  expect(file).toBe(new File(Paths.document, 'club-map-packs', 'p1.pmtiles').uri);
  expect(style.sources[CLUB_PACK_SOURCE]).toEqual({
    type: 'raster',
    url: `pmtiles://${file}`,
    tileSize: 256,
    // The pack's map zooms 10 to 16, as tile zooms (USGS's deepest is 16).
    minzoom: 11,
    maxzoom: 16,
    bounds: [-94.1, 45.9, -93.9, 46.1],
    attribution: serviceCredit(BASEMAPS.aerial),
  });
  expect(style.sources[CLUB_PACK_SOURCE]).toEqual(
    clubPackSource(pack, { url: `pmtiles://${file}` }, serviceCredit(BASEMAPS.aerial)),
  );
  expect(style.layers.map((l) => l.id).slice(0, 3)).toEqual([
    'ground',
    'imagery',
    CLUB_PACK_SOURCE,
  ]);
  // A Topo pack (USGS topo) is credited as its basemap.
  expect(basemapStyle('topo', onBasemap(pack)).sources[CLUB_PACK_SOURCE]).toMatchObject({
    attribution: serviceCredit(BASEMAPS.topo),
  });
});

it('draws the contours and public land within a pack from its extracts on the phone', () => {
  const withLand = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
  const style = mapStyle(withLand, onBasemap({ ...pack, extracts: ['contours', 'publicLand'] }));
  const contours = clubPackExtractFile('p1', CONTOUR_ARCHIVE).uri;
  expect(contours).toBe(new File(Paths.document, 'club-map-packs', 'p1.contours.pmtiles').uri);
  expect(style.sources[`${PACK_EXTRACT_SOURCE}-1`]).toEqual(
    packExtractSource(pack, 'contours', contours),
  );
  expect(style.sources[`${PACK_EXTRACT_SOURCE}-2`]).toEqual(
    packExtractSource(pack, 'publicLand', clubPackExtractFile('p1', PUBLIC_LAND_ARCHIVE).uri),
  );
  // A pack saved with none draws them from the live archives only.
  expect(mapStyle(withLand, onBasemap(pack))).toEqual(
    buildMapStyle(withLand, {
      theme: 'dark',
      tileHost: null,
      clubPacks: [
        clubPackSource(
          pack,
          { url: `pmtiles://${clubMapPackFile('p1').uri}` },
          serviceCredit(BASEMAPS.aerial),
        ),
      ],
    }),
  );
});

describe("a pack's extracts draw on any basemap: they belong to its area (STATUS, #509 follow-up)", () => {
  const withLand = (basemap: BasemapLayerId) =>
    switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, basemap), 'publicLand', true);
  /** Home Farm's one pack, of `basemap`'s tiles, saved with its contours and public land. */
  const onlyPack = (basemap: BasemapLayerId) =>
    localClubPackFixture({
      source: BASEMAPS[basemap === 'hybrid' ? 'aerial' : 'topo'].source,
      extracts: ['contours', 'publicLand'],
    });
  const drawn = (basemap: BasemapLayerId, packs: ReturnType<typeof onlyPack>[]) => {
    const { sources } = mapStyle(withLand(basemap), clubMapLayers(packs, basemap));
    return {
      archive: CLUB_PACK_SOURCE in sources,
      extracts: Object.keys(sources)
        .filter((id) => id.startsWith(PACK_EXTRACT_SOURCE))
        .sort(),
    };
  };
  const both = [`${PACK_EXTRACT_SOURCE}-1`, `${PACK_EXTRACT_SOURCE}-2`];

  it.each([
    ['a Topo-only pack on Hybrid', 'topo', 'hybrid'],
    ['a Hybrid-only pack on Topo', 'hybrid', 'topo'],
  ] as const)('%s: its extracts, not its archive', (_name, built, shown) => {
    expect(drawn(shown, [onlyPack(built)])).toEqual({ archive: false, extracts: both });
    expect(drawn(built, [onlyPack(built)])).toEqual({ archive: true, extracts: both });
  });

  it('no pack: no extracts', () => {
    expect(drawn('hybrid', [])).toEqual({ archive: false, extracts: [] });
  });
});
