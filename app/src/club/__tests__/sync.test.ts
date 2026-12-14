// Joining from a Club QR code (offline), then redeeming and syncing against a fake API.
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { fakeMapPackFiles } from '../../test-utils/fakeMapPackFiles';
import {
  CLUB_CHANNEL_KEY,
  CLUB_ID,
  INVITE_TOKEN,
  USER_ID,
  fakeClubApi,
  mapPack,
  memorySecureStorage,
  rosterMember,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl, partyJoinUrl } from '../../test-utils/joinLinks';
import { loadClubMembers, saveClubMembers } from '../members';
import { SECURE_KEYS } from '../../storage/secure';
import { clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { APP_FEATURE_LEVEL, ClubApiRequestError, hasClubFeatures } from '@huntclub/shared';
import { entitlementOf } from '../entitlement';
import {
  loadClubZones,
  loadClubStands,
  loadClubs,
  loadPendingInvite,
  loadAdminClubKeys,
  loadClubJoinLinks,
  loadClubRadio,
  loadClubKeyChanges,
  UNSYNCED_CLUB_NAME,
} from '../store';
import {
  NotAClubLinkError,
  inviteRefusalOf,
  joinClubFromLink,
  syncAllClubs,
  syncMapPacks,
  syncClub,
} from '../sync';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const profile = { displayName: 'Max', initials: 'MX' };
let secrets = memorySecureStorage();
beforeEach(() => {
  secrets = memorySecureStorage();
});

async function db() {
  const d = createTestDatabase();
  await migrate(d, migrations);
  return d;
}

it('two Club QR codes scanned at the same moment are both kept', async () => {
  const d = await db();
  const other = '00000000-0000-4000-8000-0000000000b2';
  await Promise.all([
    joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW),
    joinClubFromLink(d, secrets, clubJoinUrl(other), profile, NOW),
  ]);
  expect(await loadClubJoinLinks(secrets)).toEqual({
    [CLUB_ID]: clubJoinUrl(),
    [other]: clubJoinUrl(other),
  });
});

it('joins offline from the link: club, radio key and invite saved, nothing sent', async () => {
  const d = await db();
  expect(await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW)).toBe(CLUB_ID);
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
  expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...profile });
  // The link (with the channel key) goes to the keystore, never to SQLite.
  expect(await loadClubJoinLinks(secrets)).toEqual({ [CLUB_ID]: clubJoinUrl() });
  const row = await d.getFirstAsync<{ channel_key: Uint8Array | null }>(
    'SELECT channel_key FROM groups',
  );
  expect(row?.channel_key).toBeNull();
});

it('refuses a party link', async () => {
  await expect(
    joinClubFromLink(await db(), secrets, partyJoinUrl(), profile, NOW),
  ).rejects.toBeInstanceOf(NotAClubLinkError);
});

it('redeems the invite once online, then stores club, stands with mesh ids and entitlement', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  const api = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' });
  await syncClub(d, api, CLUB_ID, NOW);

  expect(api.redeemInvite).toHaveBeenCalledWith({
    token: INVITE_TOKEN,
    ...profile,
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

const UNTIL = '2027-09-01T00:00:00.000Z';
const featuresUntil = async (d: Awaited<ReturnType<typeof db>>) =>
  (await loadClubs(d))[0]!.featuresUntil;
const token = async (d: Awaited<ReturnType<typeof db>>) =>
  (await d.getFirstAsync<{ entitlement_token: string | null }>(
    'SELECT entitlement_token FROM groups',
  ))!.entitlement_token;

async function synced() {
  const d = await db();
  const api = fakeClubApi({ onRoster: true, featuresUntil: UNTIL });
  await syncClub(d, api, CLUB_ID, NOW);
  expect(await featuresUntil(d)).toBe(Date.parse(UNTIL));
  return { d, api };
}

describe('the entitlement token (club features open only from a token the club API signed)', () => {
  it("stays closed when the phone's stored data is edited", async () => {
    const { d } = await synced();
    // The old column, and a token whose date was rewritten: neither opens anything.
    await d.runAsync('UPDATE groups SET features_until = ?', Date.parse('2099-01-01T00:00:00Z'));
    expect(await featuresUntil(d)).toBe(Date.parse(UNTIL));
    const [claims, signature] = (await token(d))!.split('.') as [string, string];
    const json = Buffer.from(claims, 'base64url').toString('ascii');
    const later = Buffer.from(json.replace(UNTIL, '2099-01-01T00:00:00.000Z')).toString(
      'base64url',
    );
    await d.runAsync('UPDATE groups SET entitlement_token = ?', `${later}.${signature}`);
    expect(await featuresUntil(d)).toBeNull();
  });

  it('stays closed for an entitlement that comes unsigned', async () => {
    const d = await db();
    const api = fakeClubApi({ onRoster: true });
    api.getEntitlement.mockResolvedValue({
      clubId: CLUB_ID,
      status: 'active',
      featuresUntil: UNTIL,
    });
    await syncClub(d, api, CLUB_ID, NOW);
    expect(await featuresUntil(d)).toBeNull();
  });

  it('keeps the last verified token offline, and when the club API could not sign', async () => {
    const { d, api } = await synced();
    api.getEntitlement.mockRejectedValueOnce(new ClubApiRequestError('network', 0));
    await syncAllClubs(d, api, secrets, NOW + 1, USER_ID);
    expect(await featuresUntil(d)).toBe(Date.parse(UNTIL));
    api.getEntitlement.mockResolvedValueOnce({
      clubId: CLUB_ID,
      status: 'active',
      featuresUntil: '2027-10-01T00:00:00.000Z',
    });
    await syncClub(d, api, CLUB_ID, NOW + 2);
    expect(await featuresUntil(d)).toBe(Date.parse(UNTIL));
  });

  it('closes when the club API says the plan ended', async () => {
    const { d, api } = await synced();
    api.getEntitlement.mockResolvedValueOnce({ clubId: CLUB_ID, status: 'canceled' });
    await syncClub(d, api, CLUB_ID, NOW + 1);
    expect(await featuresUntil(d)).toBeNull();
    expect(await token(d)).toBeNull();
  });
});

it('keeps the offline join when the network is down, and reports the failure', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  const { failed } = await syncAllClubs(d, fakeClubApi({ offline: true }), secrets, NOW);
  expect(failed).toHaveLength(1);
  expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: true, name: UNSYNCED_CLUB_NAME });
});

describe('an invite the club refuses (owner bug 2026-12-05: a second phone could not join)', () => {
  it.each([
    'invite_not_found',
    'invite_expired',
    'invite_used_up',
    'club_inactive',
    'club_full',
    'member_removed',
  ] as const)(
    'reports %s as refused, not as a failure, and keeps the club for the radio',
    async (reason) => {
      const d = await db();
      await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
      const result = await syncAllClubs(d, fakeClubApi({ redeemRefusal: reason }), secrets, NOW);
      expect(result).toEqual({ synced: [], failed: [], refused: [{ clubId: CLUB_ID, reason }] });
      expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: true });
      expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...profile });
      const radio = await loadClubRadio(d, secrets, await loadClubs(d));
      expect(radio.club?.channelSet).toEqual(decodeJoinUrl(clubJoinUrl()).channelSet);
    },
  );

  it('offline, or signed out on the server, is a failure to retry, never a refusal', async () => {
    expect(inviteRefusalOf(new ClubApiRequestError('network', 0))).toBeNull();
    expect(inviteRefusalOf(new ClubApiRequestError('not_authenticated', 401))).toBeNull();
    expect(inviteRefusalOf(new ClubApiRequestError('forbidden', 403))).toBeNull();
    expect(inviteRefusalOf(new Error('boom'))).toBeNull();
    expect(inviteRefusalOf(new ClubApiRequestError('invite_expired', 403))).toBe('invite_expired');
  });

  it('redeems a new code for the same club once the admin makes one', async () => {
    const d = await db();
    await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
    await syncAllClubs(d, fakeClubApi({ redeemRefusal: 'invite_expired' }), secrets, NOW);
    const fresh = 'cd'.repeat(32);
    await joinClubFromLink(d, secrets, clubJoinUrl(CLUB_ID, fresh), profile, NOW + 1);
    const api = fakeClubApi();
    expect(await syncAllClubs(d, api, secrets, NOW + 2)).toEqual({
      synced: [CLUB_ID],
      failed: [],
      refused: [],
    });
    expect(api.redeemInvite).toHaveBeenCalledWith({
      token: fresh,
      ...profile,
      appLevel: APP_FEATURE_LEVEL,
    });
    expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: false, name: 'Oak Ridge' });
  });
});

it('never asks for a club another account synced on this phone, and keeps it for the radio', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW); // the first account redeems and syncs
  // Signed out, then another account signs in: it belongs to no club.
  const other = fakeClubApi();
  const { failed } = await syncAllClubs(d, other, secrets, NOW + 1);
  expect(failed).toEqual([]);
  expect(other.listMyClubs).toHaveBeenCalledTimes(1);
  for (const call of [
    other.listStands,
    other.listZones,
    other.getEntitlement,
    other.redeemInvite,
  ]) {
    expect(call).not.toHaveBeenCalled();
  }
  expect((await loadClubs(d))[0]).toMatchObject({ id: CLUB_ID, name: 'Oak Ridge', syncedAt: NOW });
});

it('closes club features when the club has no paid-through date', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  const [club] = await loadClubs(d);
  expect(entitlementOf(club!)).toBeNull();
});

it('gives the radio the club: stands, zones, grace time and the club channels from the link', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  const { club: radio, hiddenClubChannels } = await loadClubRadio(d, secrets, await loadClubs(d));
  expect(hiddenClubChannels).toEqual([]);
  expect(radio).toMatchObject({ clubId: CLUB_ID, graceMinutes: 30, zones: [] });
  expect(radio!.stands.map((s) => s.meshId)).toEqual([1, 2]);
  expect(radio!.channelSet).toEqual(decodeJoinUrl(clubJoinUrl()).channelSet);
});

it('leaves the channels out when the saved link is for another club', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  const other = '00000000-0000-4000-8000-0000000000ff';
  await secrets.set(SECURE_KEYS.clubJoinLinks, JSON.stringify({ [other]: clubJoinUrl(other) }));
  expect((await loadClubRadio(d, secrets, await loadClubs(d))).club!.channelSet).toBeUndefined();
});

it("returns a hidden club's channels only as channels never to use, and no club", async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  // The saved club is hidden from the signed-in account (clubsForAccount listed none).
  expect(await loadClubRadio(d, secrets, [])).toEqual({
    club: null,
    hiddenClubChannels: [decodeJoinUrl(clubJoinUrl()).channelSet],
  });
});

it('has no club and nothing hidden on a phone without a club', async () => {
  expect(await loadClubRadio(await db(), secrets, [])).toEqual({
    club: null,
    hiddenClubChannels: [],
  });
});

it('fetches map packs apart from the club sync, and a failed download never throws', async () => {
  const d = await db();
  await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
  const api = fakeClubApi({ mapPacks: () => [mapPack('p1')] });
  const { files, fail } = fakeMapPackFiles();
  fail(true);
  await syncClub(d, api, CLUB_ID, NOW);
  // The club sync never waits on a large file.
  expect(api.listMapPacks).not.toHaveBeenCalled();
  expect((await loadClubs(d))[0]?.syncedAt).toBe(NOW);
  await expect(
    syncMapPacks(d, api, { files, env: 'dev' }, [CLUB_ID], NOW),
  ).resolves.toBeUndefined();
  expect(files.download).toHaveBeenCalledTimes(1);
});

const PAID = '2027-02-01T00:00:00.000Z';

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it("brings the account's club with role and entitlement, and the admin's radio key", async () => {
    const d = await db();
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    expect(await syncAllClubs(d, api, secrets, NOW)).toEqual({
      synced: [CLUB_ID],
      failed: [],
      refused: [],
    });
    const [club] = await loadClubs(d);
    expect(club).toMatchObject({
      id: CLUB_ID,
      name: 'Oak Ridge',
      role: 'admin',
      pendingInvite: false,
      syncedAt: NOW,
    });
    expect(hasClubFeatures(entitlementOf(club!), NOW)).toBe(true);
    expect(api.redeemInvite).not.toHaveBeenCalled();
    expect((await loadClubStands(d, CLUB_ID)).map((s) => s.meshId)).toEqual([1, 2]);
    // The admin's key is the one in the club's QR codes: the same channels on the radio.
    const { club: radio } = await loadClubRadio(d, secrets, await loadClubs(d));
    expect(radio!.channelSet).toEqual(decodeJoinUrl(clubJoinUrl()).channelSet);
    expect(secrets.items.has(SECURE_KEYS.clubJoinLinks)).toBe(false);
  });

  it('brings a member their club, but no radio key: that comes only from the Club QR code', async () => {
    const d = await db();
    const api = fakeClubApi({ onRoster: true });
    await syncAllClubs(d, api, secrets, NOW);
    expect((await loadClubs(d))[0]).toMatchObject({ id: CLUB_ID, role: 'member' });
    expect(api.getClubSecret).not.toHaveBeenCalled();
    expect((await loadClubRadio(d, secrets, await loadClubs(d))).club!.channelSet).toBeUndefined();
    expect(secrets.items.size).toBe(0);
  });

  it('adds nothing offline, and reports no failure for a club it never had', async () => {
    const d = await db();
    const api = fakeClubApi({ onRoster: true, admin: true, offline: true });
    expect(await syncAllClubs(d, api, secrets, NOW)).toEqual({
      synced: [],
      failed: [],
      refused: [],
    });
    expect(await loadClubs(d)).toEqual([]);
    expect(secrets.items.size).toBe(0);
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it('never brings back a club the account has left, nor asks the API for it', async () => {
    const d = await db();
    await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), secrets, NOW);
    // Off the roster now (GET /me/clubs lists it no more): kept for the radio, never synced.
    const left = fakeClubApi();
    await syncAllClubs(d, left, secrets, NOW + 1);
    expect(left.listStands).not.toHaveBeenCalled();
    expect(left.getClubSecret).not.toHaveBeenCalled();
    expect((await loadClubs(d)).map((c) => [c.id, c.syncedAt])).toEqual([[CLUB_ID, NOW]]);
  });

  it('keeps each member’s radio, when the club knows it, for their signal', async () => {
    const d = await db();
    await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW);
    await saveClubMembers(d, CLUB_ID, [
      { ...rosterMember(1, 'Ada Admin', 'AA', 'admin'), nodeId: 0xa1b2c3d4 },
      rosterMember(2, 'Bo Burke', 'BB'),
    ]);
    const [ada, bo] = await loadClubMembers(d, CLUB_ID);
    expect(ada).toMatchObject({ displayName: 'Ada Admin', nodeId: 0xa1b2c3d4 });
    expect(bo).toEqual({
      userId: rosterMember(2, '', '').userId,
      displayName: 'Bo Burke',
      initials: 'BB',
      role: 'member',
    });
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  // Owner bug 2026-12-06: a club that took the account off its roster still said "Member",
  // "Club features are on" and its old roster, and refused the hunter's name.
  it('drops the role, features and roster of a club that took this account off', async () => {
    const d = await db();
    const others = [rosterMember(1, 'Ada Admin', 'AA', 'admin')];
    await syncAllClubs(
      d,
      fakeClubApi({ onRoster: true, featuresUntil: '2027-02-01T00:00:00.000Z', others }),
      secrets,
      NOW,
      USER_ID,
    );
    expect(await loadClubMembers(d, CLUB_ID)).toHaveLength(2);
    // Offline: nothing is known, nothing changes.
    await syncAllClubs(d, fakeClubApi({ offline: true }), secrets, NOW + 1, USER_ID);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member' });

    await syncAllClubs(d, fakeClubApi(), secrets, NOW + 2, USER_ID);
    const [club] = await loadClubs(d);
    expect(club).toMatchObject({ id: CLUB_ID, role: null, memberUserId: USER_ID });
    expect(hasClubFeatures(entitlementOf(club!), NOW + 2)).toBe(false);
    expect(await loadClubMembers(d, CLUB_ID)).toEqual([]);
    // The radio keeps the club (its channels come from the Club QR code it was joined with).
    expect((await loadClubRadio(d, secrets, [club!])).club).not.toBeNull();
  });

  it("leaves another account's club on this phone as it was", async () => {
    const d = await db();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), secrets, NOW, USER_ID);
    await syncAllClubs(d, fakeClubApi(), secrets, NOW + 1, 'another-account');
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member', memberUserId: USER_ID });
  });

  it('rejoins with a new Club QR code after being taken off the roster', async () => {
    const d = await db();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), secrets, NOW, USER_ID);
    await syncAllClubs(d, fakeClubApi(), secrets, NOW + 1, USER_ID);
    await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW + 2, USER_ID);
    expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...profile });
    const api = fakeClubApi();
    await syncAllClubs(d, api, secrets, NOW + 3, USER_ID);
    expect(api.redeemInvite).toHaveBeenCalledTimes(1);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member', pendingInvite: false });
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it("scanning the account's own club's code records nothing to redeem for the signed-in account's own club", async () => {
    const d = await db();
    await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), secrets, NOW);
    await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW + 1, USER_ID);
    expect(await loadPendingInvite(d, CLUB_ID)).toBeNull();
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'admin', pendingInvite: false });
  });

  it('scanning a club another account synced here redeems for the signed-in account', async () => {
    const d = await db();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), secrets, NOW);
    await joinClubFromLink(d, secrets, clubJoinUrl(), profile, NOW + 1, 'another-account');
    expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...profile });
  });

  it('keeps the saved key offline and through a role change; drops it once off the roster', async () => {
    const d = await db();
    const sync = (api: ReturnType<typeof fakeClubApi>, at: number) =>
      syncAllClubs(d, api, secrets, at, USER_ID);
    await sync(fakeClubApi({ onRoster: true, admin: true }), NOW);
    const radioKey = async () =>
      (await loadClubRadio(d, secrets, await loadClubs(d))).club!.channelSet;
    await sync(fakeClubApi({ onRoster: true, offline: true }), NOW + 1);
    expect(await radioKey()).toBeDefined();
    // A role reported as member (field audit R7): the club channel stays on the radio.
    await sync(fakeClubApi({ onRoster: true }), NOW + 2);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member' });
    expect(await radioKey()).toBeDefined();
    // Confirmed off the roster: the admin key goes.
    await sync(fakeClubApi(), NOW + 3);
    expect(await radioKey()).toBeUndefined();
    expect(secrets.items.has(SECURE_KEYS.clubAdminKeys)).toBe(false);
  });
});

/** The club's key after Reset club key, and its new Club QR code. */
const NEW_KEY = Buffer.from(seededRandom(9)(32)).toString('base64');
const newCode = () => clubJoinUrl(CLUB_ID, INVITE_TOKEN, undefined, NEW_KEY);

/** The club channel this phone's radio would carry now. */
const clubChannelSetOn = async (d: Awaited<ReturnType<typeof db>>) =>
  (await loadClubRadio(d, secrets, await loadClubs(d))).club!.channelSet;

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  describe('Reset club key: a new Club QR code goes on the radio once the club confirms it', () => {
    it('after a demotion, the new code goes on the radio at the next sync, and stays', async () => {
      const d = await db();
      const sync = (api: ReturnType<typeof fakeClubApi>, at: number) =>
        syncAllClubs(d, api, secrets, at, USER_ID);
      await sync(fakeClubApi({ onRoster: true, admin: true }), NOW);
      await sync(fakeClubApi({ onRoster: true }), NOW + 1);
      await joinClubFromLink(d, secrets, newCode(), profile, NOW + 2, USER_ID);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(CLUB_CHANNEL_KEY)); // held until confirmed
      await sync(fakeClubApi({ onRoster: true }), NOW + 3);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
      expect(await loadClubKeyChanges(secrets)).toEqual({});
      await sync(fakeClubApi({ onRoster: true }), NOW + 4);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
    });

    it('an admin scanning the new code keeps the saved key; the sync brings the club’s key', async () => {
      const d = await db();
      const api = fakeClubApi({ onRoster: true, admin: true });
      await syncAllClubs(d, api, secrets, NOW, USER_ID);
      await api.resetClubKey(CLUB_ID, { channelKey: NEW_KEY });
      await joinClubFromLink(d, secrets, newCode(), profile, NOW + 1, USER_ID);
      expect(await loadAdminClubKeys(secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
      await syncAllClubs(d, api, secrets, NOW + 2, USER_ID);
      expect((await loadAdminClubKeys(secrets))[CLUB_ID]).toBe(NEW_KEY);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
    });
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  describe('Reset club key: a new Club QR code goes on the radio once the club confirms it', () => {
    it('a code scanned while a sync waits on the network waits for the next one', async () => {
      const d = await db();
      await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), secrets, NOW, USER_ID);
      // Weak signal: the club key request hangs, then fails (a failed read keeps the saved key).
      const api = fakeClubApi({ onRoster: true, admin: true });
      let fail: () => void = () => undefined;
      let asked: () => void = () => undefined;
      const waiting = new Promise<void>((resolve) => (asked = resolve));
      api.getClubSecret.mockImplementation(() => {
        asked();
        return new Promise((_resolve, reject) => (fail = () => reject(new Error('network'))));
      });
      const sync = syncAllClubs(d, api, secrets, NOW + 1, USER_ID);
      await waiting;
      await joinClubFromLink(d, secrets, newCode(), profile, NOW + 2, USER_ID);
      fail();
      await sync;
      expect(await loadAdminClubKeys(secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
      expect(Object.keys(await loadClubKeyChanges(secrets))).toEqual([CLUB_ID]);
    });

    it("leaves another club's saved admin key alone", async () => {
      const d = await db();
      const other = '00000000-0000-4000-8000-0000000000b2';
      await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), secrets, NOW);
      await joinClubFromLink(
        d,
        secrets,
        clubJoinUrl(other, INVITE_TOKEN, undefined, NEW_KEY),
        profile,
        NOW + 1,
      );
      expect(await loadAdminClubKeys(secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
    });
  });
});
