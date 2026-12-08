// The Map layers sheet's line about the club's downloaded map pack.
import { formatShortDate } from '@huntclub/shared';
import { CLUB_MAP_TITLE } from '../../club/mapPacks';
import { clubPackText, savedSummary } from '../components/LayersSheet';
import { formatBytes } from '../tiles';

it('says when the club map was downloaded and how big it is', () => {
  const downloadedAt = Date.parse('2026-11-26T12:00:00Z');
  const pack = {
    clubId: 'c1',
    propertyId: 'home',
    propertyName: 'Home Farm',
    source: 'usgs-topo',
    packId: 'p1',
    bounds: [-94.1, 45.9, -93.9, 46.1] as [number, number, number, number],
    minZoom: 10,
    maxZoom: 16,
    sizeBytes: 48_000_000,
    builtAt: '2026-11-20T08:00:00.000Z',
    localUri: 'file:///p1.pmtiles',
    downloadedAt,
  };
  expect(clubPackText(pack)).toBe(
    `Downloaded ${formatShortDate(new Date(downloadedAt))} · ${formatBytes(48_000_000)}`,
  );
  // The row's title is Club map: its second line never repeats it.
  expect(clubPackText(pack)).not.toContain(CLUB_MAP_TITLE);
  // The Layers row under Saved on this phone names it once, before the same line.
  expect(savedSummary([], [pack])).toBe(`${CLUB_MAP_TITLE}, Home Farm · ${clubPackText(pack)}`);
  // One per property: how many club maps are saved.
  expect(savedSummary([], [pack, { ...pack, propertyId: 'east', packId: 'p2' }])).toBe(
    '2 club maps',
  );
});
