// Joining from a Club QR code (offline), then redeeming and syncing against a fake API.
import {
  CLUB_ID,
  INVITE_TOKEN,
  PHONE_PROFILE,
  USER_ID,
  fakeClubApi,
} from '../../test-utils/fakeClubApi';
import {
  entitlementTokenOn,
  featuresUntilOn,
  keystoreEachTest,
  NOW,
  syncDb,
  syncedWithPlan,
  UNTIL,
} from '../../test-utils/clubSync';
import { clubJoinUrl, partyJoinUrl } from '../../test-utils/joinLinks';
import { APP_FEATURE_LEVEL, ClubApiRequestError, hasClubFeatures } from '@huntclub/shared';
import { entitlementOf } from '../entitlement';
import {
  loadClubZones,
  loadClubStands,
  loadClubs,
  loadPendingInvite,
  loadClubJoinLinks,
  UNSYNCED_CLUB_NAME,
} from '../store';
import { NotAClubLinkError, joinClubFromLink, syncAllClubs, syncClub } from '../sync';

const keystore = keystoreEachTest();

it('two Club QR codes scanned at the same moment are both kept', async () => {
  const d = await syncDb();
  const other = '00000000-0000-4000-8000-0000000000b2';
  await Promise.all([
    joinClubFromLink(d, keystore.secrets, { url: clubJoinUrl(), profile: PHONE_PROFILE, now: NOW }),
    joinClubFromLink(d, keystore.secrets, {
      url: clubJoinUrl(other),
      profile: PHONE_PROFILE,
      now: NOW,
    }),
  ]);
  expect(await loadClubJoinLinks(keystore.secrets)).toEqual({
    [CLUB_ID]: clubJoinUrl(),
    [other]: clubJoinUrl(other),
  });
});

it('joins offline from the link: club, radio key and invite saved, nothing sent', async () => {
  const d = await syncDb();
  expect(
    await joinClubFromLink(d, keystore.secrets, {
      url: clubJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    }),
  ).toBe(CLUB_ID);
  expect(await loadClubs(d)).toEqual([
    {
      id: CLUB_ID,
      name: UNSYNCED_CLUB_NAME,
      role: null,
      memberUserId: null,
      featuresUntil: null,
      pendingInvite: true,
      syncedAt: null,
      graceMinutes: 30,
      region: null,
      locationPolicy: 'exact',
      showExact: false,
      createdBy: null,
    },
  ]);
  expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...PHONE_PROFILE });
  // The link (with the channel key) goes to the keystore, never to SQLite.
  expect(await loadClubJoinLinks(keystore.secrets)).toEqual({ [CLUB_ID]: clubJoinUrl() });
  const row = await d.getFirstAsync<{ channel_key: Uint8Array | null }>(
    'SELECT channel_key FROM groups',
  );
  expect(row?.channel_key).toBeNull();
});

it('refuses a party link', async () => {
  await expect(
    joinClubFromLink(await syncDb(), keystore.secrets, {
      url: partyJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    }),
  ).rejects.toBeInstanceOf(NotAClubLinkError);
});

it('redeems the invite once online, then stores club, stands with mesh ids and entitlement', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  const api = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' });
  await syncClub(d, api, CLUB_ID, NOW);

  expect(api.redeemInvite).toHaveBeenCalledWith({
    token: INVITE_TOKEN,
    ...PHONE_PROFILE,
    appLevel: APP_FEATURE_LEVEL,
  });
  const [club] = await loadClubs(d);
  expect(club).toMatchObject({
    name: 'Oak Ridge',
    role: 'member',
    pendingInvite: false,
    syncedAt: NOW,
  });
  expect(hasClubFeatures(entitlementOf(club!), NOW)).toBe(true);
  expect((await loadClubStands(d, CLUB_ID)).map((s) => [s.meshId, s.name])).toEqual([
    [1, 'Creek Stand'],
    [2, 'Ridge Ladder'],
  ]);
  expect(await loadClubZones(d, CLUB_ID)).toEqual([]);

  // The next sync doesn't redeem again.
  await syncClub(d, api, CLUB_ID, NOW + 1);
  expect(api.redeemInvite).toHaveBeenCalledTimes(1);
});

describe('the entitlement token (club features open only from a token the club API signed)', () => {
  it("stays closed when the phone's stored data is edited", async () => {
    const { d } = await syncedWithPlan();
    // The old column, and a token whose date was rewritten: neither opens anything.
    await d.runAsync('UPDATE groups SET features_until = ?', Date.parse('2099-01-01T00:00:00Z'));
    expect(await featuresUntilOn(d)).toBe(Date.parse(UNTIL));
    const [claims, signature] = (await entitlementTokenOn(d))!.split('.') as [string, string];
    const json = Buffer.from(claims, 'base64url').toString('ascii');
    const later = Buffer.from(json.replace(UNTIL, '2099-01-01T00:00:00.000Z')).toString(
      'base64url',
    );
    await d.runAsync('UPDATE groups SET entitlement_token = ?', `${later}.${signature}`);
    expect(await featuresUntilOn(d)).toBeNull();
  });

  it('stays closed for an entitlement that comes unsigned', async () => {
    const d = await syncDb();
    const api = fakeClubApi({ onRoster: true });
    api.getEntitlement.mockResolvedValue({
      clubId: CLUB_ID,
      status: 'active',
      featuresUntil: UNTIL,
    });
    await syncClub(d, api, CLUB_ID, NOW);
    expect(await featuresUntilOn(d)).toBeNull();
  });

  it('keeps the last verified token offline, and when the club API could not sign', async () => {
    const { d, api } = await syncedWithPlan();
    api.getEntitlement.mockRejectedValueOnce(new ClubApiRequestError('network', 0));
    await syncAllClubs(d, api, keystore.secrets, NOW + 1, USER_ID);
    expect(await featuresUntilOn(d)).toBe(Date.parse(UNTIL));
    api.getEntitlement.mockResolvedValueOnce({
      clubId: CLUB_ID,
      status: 'active',
      featuresUntil: '2027-10-01T00:00:00.000Z',
    });
    await syncClub(d, api, CLUB_ID, NOW + 2);
    expect(await featuresUntilOn(d)).toBe(Date.parse(UNTIL));
  });

  it('closes when the club API says the plan ended', async () => {
    const { d, api } = await syncedWithPlan();
    api.getEntitlement.mockResolvedValueOnce({ clubId: CLUB_ID, status: 'canceled' });
    await syncClub(d, api, CLUB_ID, NOW + 1);
    expect(await featuresUntilOn(d)).toBeNull();
    expect(await entitlementTokenOn(d)).toBeNull();
  });
});

it('keeps the offline join when the network is down, and reports the failure', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  const { failed } = await syncAllClubs(d, fakeClubApi({ offline: true }), keystore.secrets, NOW);
  expect(failed).toHaveLength(1);
  expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: true, name: UNSYNCED_CLUB_NAME });
});

it("keeps the club's time zone from its sync (migration 39), offline too, and follows a change", async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  // Before its first sync, and for a club saved before club time zones: none (the phone's).
  expect((await loadClubs(d))[0]).not.toHaveProperty('timeZone');
  await syncClub(d, fakeClubApi({ onRoster: true, timeZone: 'America/Chicago' }), CLUB_ID, NOW);
  expect((await loadClubs(d))[0]).toMatchObject({ timeZone: 'America/Chicago' });
  // No signal: the zone stays as last synced.
  await syncAllClubs(d, fakeClubApi({ offline: true }), keystore.secrets, NOW + 1, USER_ID);
  expect((await loadClubs(d))[0]).toMatchObject({ timeZone: 'America/Chicago' });
  // The admin moved it on the web: the next sync brings the new one.
  await syncClub(d, fakeClubApi({ onRoster: true, timeZone: 'America/Denver' }), CLUB_ID, NOW + 2);
  expect((await loadClubs(d))[0]).toMatchObject({ timeZone: 'America/Denver' });
});
