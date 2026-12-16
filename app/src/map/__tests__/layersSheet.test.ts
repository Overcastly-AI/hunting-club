// The Map layers sheet's line about the club's downloaded map pack.
import { formatShortDate } from '@huntclub/shared';
import { CLUB_MAP_TITLE } from '../../club/mapPacks';
import { clubPackText, savedSummary } from '../components/layers/layersWords';
import { formatBytes } from '../tiles';
import { localClubPackFixture } from '../../test-utils/mapFixtures';

it('says when the club map was downloaded and how big it is', () => {
  const downloadedAt = Date.parse('2026-11-26T12:00:00Z');
  const pack = localClubPackFixture({ downloadedAt });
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
