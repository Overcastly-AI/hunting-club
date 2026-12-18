// Location privacy (Milestone 17) on the phone: where the club's policy comes from (sync, the
// Club QR code, the mesh), that offline sources only ever narrow it, the hunter's own Show my
// exact location, and the app level the club needs before it offers Zone only.
import { APP_FEATURE_LEVEL } from '@huntclub/shared';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import {
  CLUB_ID,
  USER_ID,
  fakeClubApi,
  memorySecureStorage,
  property,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { loadClubRadio, loadClubs, saveHeardClubPolicy, saveShowExact } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const profile = { displayName: 'Max', initials: 'MX' };
const NORTH_FARM = property(1, {
  name: 'North Farm',
  boundary: {
    type: 'Polygon',
    coordinates: [
      [
        [-94.01, 46.0],
        [-94.0, 46.0],
        [-94.0, 46.01],
        [-94.01, 46.01],
        [-94.01, 46.0],
      ],
    ],
  },
});

async function db() {
  const d = createTestDatabase();
  await migrate(d, migrations);
  return d;
}
const policyOf = async (d: Awaited<ReturnType<typeof db>>) => (await loadClubs(d))[0]!;

it('a club joined from an older Club QR code is Exact until the club says otherwise', async () => {
  const d = await db();
  await joinClubFromLink(d, memorySecureStorage(), { url: clubJoinUrl(), profile, now: NOW });
  expect(await policyOf(d)).toMatchObject({ locationPolicy: 'exact', showExact: false });
});

it('a Club QR code saying Zone only narrows at once; one saying Exact never widens', async () => {
  const d = await db();
  const zoneCode = clubJoinUrl(CLUB_ID, undefined, undefined, undefined, 'zone');
  await joinClubFromLink(d, memorySecureStorage(), { url: zoneCode, profile, now: NOW });
  expect((await policyOf(d)).locationPolicy).toBe('zone');
  const exactCode = clubJoinUrl(CLUB_ID, undefined, undefined, undefined, 'exact');
  await joinClubFromLink(d, memorySecureStorage(), { url: exactCode, profile, now: NOW + 1 });
  expect((await policyOf(d)).locationPolicy).toBe('zone');
});

it('the club sync is the one source that widens: it saves the club policy as it is', async () => {
  const d = await db();
  const zoneCode = clubJoinUrl(CLUB_ID, undefined, undefined, undefined, 'zone');
  await joinClubFromLink(d, memorySecureStorage(), { url: zoneCode, profile, now: NOW });
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  expect((await policyOf(d)).locationPolicy).toBe('exact');

  const admin = fakeClubApi({ admin: true, onRoster: true });
  await admin.updateClub(CLUB_ID, { locationPolicy: 'zone' });
  await syncClub(d, admin, CLUB_ID, NOW + 1);
  expect((await policyOf(d)).locationPolicy).toBe('zone');
});

it('heard over the mesh: Zone only narrows at once, Exact waits for the sync', async () => {
  const d = await db();
  await joinClubFromLink(d, memorySecureStorage(), { url: clubJoinUrl(), profile, now: NOW });
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  await saveHeardClubPolicy(d, CLUB_ID, 'zone');
  expect((await policyOf(d)).locationPolicy).toBe('zone');
  await saveHeardClubPolicy(d, CLUB_ID, 'exact');
  expect((await policyOf(d)).locationPolicy).toBe('zone');
});

it('Show my exact location is kept on this phone, and the radio gets it with the policy and properties', async () => {
  const d = await db();
  const secrets = memorySecureStorage();
  const zoneCode = clubJoinUrl(CLUB_ID, undefined, undefined, undefined, 'zone');
  await joinClubFromLink(d, secrets, { url: zoneCode, profile, now: NOW });
  const api = fakeClubApi({ admin: true, onRoster: true, properties: [NORTH_FARM] });
  await api.updateClub(CLUB_ID, { locationPolicy: 'zone' });
  await syncClub(d, api, CLUB_ID, NOW);
  await saveShowExact(d, CLUB_ID, true);
  const { club } = await loadClubRadio(d, secrets, await loadClubs(d));
  expect(club).toMatchObject({
    locationPolicy: 'zone',
    showExact: true,
    properties: [{ meshId: 1, name: 'North Farm', boundary: NORTH_FARM.boundary }],
  });
  // A later sync never touches the hunter's own choice.
  await syncClub(d, api, CLUB_ID, NOW + 1);
  expect((await policyOf(d)).showExact).toBe(true);
});

it('tells the club this app knows the location policy, once, when its roster has an older level', async () => {
  const d = await db();
  const behind = fakeClubApi({ onRoster: true, appLevel: 0 });
  await syncClub(d, behind, CLUB_ID, NOW);
  expect(behind.updateMemberProfile).toHaveBeenCalledWith(CLUB_ID, USER_ID, {
    appLevel: APP_FEATURE_LEVEL,
  });
  await syncClub(d, behind, CLUB_ID, NOW + 1);
  expect(behind.updateMemberProfile).toHaveBeenCalledTimes(1);

  const current = fakeClubApi({ onRoster: true });
  await syncClub(d, current, CLUB_ID, NOW + 2);
  expect(current.updateMemberProfile).not.toHaveBeenCalled();
});

it('a failed report never fails the sync (it is tried again next time)', async () => {
  const d = await db();
  const api = fakeClubApi({ onRoster: true, appLevel: 0 });
  api.updateMemberProfile.mockRejectedValueOnce(new Error('offline'));
  await expect(syncClub(d, api, CLUB_ID, NOW)).resolves.toBeUndefined();
  await syncClub(d, api, CLUB_ID, NOW + 1);
  expect(api.updateMemberProfile).toHaveBeenCalledTimes(2);
});
