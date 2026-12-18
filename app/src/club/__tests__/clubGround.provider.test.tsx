// The club's property line and zones for the Map tab: every member's phone keeps them from the
// sync and shows them offline; an admin's change shows at once, before it reaches the cloud.
import { propertyLinePolygon } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { TEST_SQUARE } from '@huntclub/shared/testing';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import {
  zone,
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { useClub, useClubGround } from '../ClubProvider';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-02T12:00:00Z');
const NORTH = zone(101, SAMPLE_PROPERTY.zones.north);
const LINE = SAMPLE_PROPERTY.boundary;

/** What the Map tab reads; pressing it adds a zone as the admin's editor does. */
function Probe() {
  const ground = useClubGround();
  const { saveZone } = useClub();
  const plot = { name: 'Food Plot', boundary: propertyLinePolygon(TEST_SQUARE) };
  return (
    <Text onPress={() => void saveZone(CLUB_ID, { fields: plot })}>
      {ground
        ? `${ground.properties.length ? 'line' : 'no line'}: ${ground.zones.map((a) => a.name).join(', ')}`
        : 'no club'}
    </Text>
  );
}

/** A phone that synced the club as `admin` or a member, then lost signal. */
async function phone(admin: boolean) {
  const synced = fakeClubApi({ admin, zones: [NORTH], boundary: LINE });
  const offline = fakeClubApi({ admin, offline: true });
  const { db, wrap } = await clubWrapper(
    { session: fakeSession(true), api: offline, secrets: memorySecureStorage() },
    () => NOW,
  );
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), { url: clubJoinUrl(), profile: me, now: NOW });
  await syncClub(db, synced, CLUB_ID, NOW);
  await render(wrap(<Probe />));
  return offline;
}

it("shows a member the club's line and zones from the phone, with no signal", async () => {
  await phone(false);
  expect(await screen.findByText('line: North 40')).toBeTruthy();
});

it("shows an admin's new zone at once, offline, before the cloud has it", async () => {
  const offline = await phone(true);
  await fireEvent.press(await screen.findByText('line: North 40'));
  expect(await screen.findByText('line: Food Plot, North 40')).toBeTruthy();
  await act(async () => undefined);
  expect(offline.createZone).toHaveBeenCalled(); // tried, no signal: it waits queued
});

it('gives a free user (no club) nothing', async () => {
  const { wrap } = await clubWrapper(
    { session: fakeSession(false), api: undefined, secrets: memorySecureStorage() },
    () => NOW,
  );
  await render(wrap(<Probe />));
  expect(await screen.findByText('no club')).toBeTruthy();
});
