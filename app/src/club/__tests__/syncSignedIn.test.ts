// Club sync signed in on a phone without the club (its admin set it up on the web), and a reset
// club key.
import {
  CLUB_CHANNEL_KEY,
  CLUB_ID,
  INVITE_TOKEN,
  PHONE_PROFILE,
  USER_ID,
  fakeClubApi,
  rosterMember,
} from '../../test-utils/fakeClubApi';
import { keystoreEachTest, NOW, syncDb } from '../../test-utils/clubSync';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { loadClubMembers, saveClubMembers } from '../members';
import { SECURE_KEYS } from '../../storage/secure';
import { clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { hasClubFeatures } from '@huntclub/shared';
import { entitlementOf } from '../entitlement';
import {
  loadClubStands,
  loadClubs,
  loadPendingInvite,
  loadAdminClubKeys,
  loadClubRadio,
  loadClubKeyChanges,
} from '../store';
import { joinClubFromLink, syncAllClubs } from '../sync';

const keystore = keystoreEachTest();

const PAID = '2027-02-01T00:00:00.000Z';

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it("brings the account's club with role and entitlement, and the admin's radio key", async () => {
    const d = await syncDb();
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    expect(await syncAllClubs(d, api, keystore.secrets, NOW)).toEqual({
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
    const { club: radio } = await loadClubRadio(d, keystore.secrets, await loadClubs(d));
    expect(radio!.channelSet).toEqual(decodeJoinUrl(clubJoinUrl()).channelSet);
    expect(keystore.secrets.items.has(SECURE_KEYS.clubJoinLinks)).toBe(false);
  });

  it('brings a member their club, but no radio key: that comes only from the Club QR code', async () => {
    const d = await syncDb();
    const api = fakeClubApi({ onRoster: true });
    await syncAllClubs(d, api, keystore.secrets, NOW);
    expect((await loadClubs(d))[0]).toMatchObject({ id: CLUB_ID, role: 'member' });
    expect(api.getClubSecret).not.toHaveBeenCalled();
    expect(
      (await loadClubRadio(d, keystore.secrets, await loadClubs(d))).club!.channelSet,
    ).toBeUndefined();
    expect(keystore.secrets.items.size).toBe(0);
  });

  it('adds nothing offline, and reports no failure for a club it never had', async () => {
    const d = await syncDb();
    const api = fakeClubApi({ onRoster: true, admin: true, offline: true });
    expect(await syncAllClubs(d, api, keystore.secrets, NOW)).toEqual({
      synced: [],
      failed: [],
      refused: [],
    });
    expect(await loadClubs(d)).toEqual([]);
    expect(keystore.secrets.items.size).toBe(0);
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it('never brings back a club the account has left, nor asks the API for it', async () => {
    const d = await syncDb();
    await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), keystore.secrets, NOW);
    // Off the roster now (GET /me/clubs lists it no more): kept for the radio, never synced.
    const left = fakeClubApi();
    await syncAllClubs(d, left, keystore.secrets, NOW + 1);
    expect(left.listStands).not.toHaveBeenCalled();
    expect(left.getClubSecret).not.toHaveBeenCalled();
    expect((await loadClubs(d)).map((c) => [c.id, c.syncedAt])).toEqual([[CLUB_ID, NOW]]);
  });

  it('keeps each member’s radio, when the club knows it, for their signal', async () => {
    const d = await syncDb();
    await joinClubFromLink(d, keystore.secrets, clubJoinUrl(), PHONE_PROFILE, NOW);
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
    const d = await syncDb();
    const others = [rosterMember(1, 'Ada Admin', 'AA', 'admin')];
    await syncAllClubs(
      d,
      fakeClubApi({ onRoster: true, featuresUntil: '2027-02-01T00:00:00.000Z', others }),
      keystore.secrets,
      NOW,
      USER_ID,
    );
    expect(await loadClubMembers(d, CLUB_ID)).toHaveLength(2);
    // Offline: nothing is known, nothing changes.
    await syncAllClubs(d, fakeClubApi({ offline: true }), keystore.secrets, NOW + 1, USER_ID);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member' });

    await syncAllClubs(d, fakeClubApi(), keystore.secrets, NOW + 2, USER_ID);
    const [club] = await loadClubs(d);
    expect(club).toMatchObject({ id: CLUB_ID, role: null, memberUserId: USER_ID });
    expect(hasClubFeatures(entitlementOf(club!), NOW + 2)).toBe(false);
    expect(await loadClubMembers(d, CLUB_ID)).toEqual([]);
    // The radio keeps the club (its channels come from the Club QR code it was joined with).
    expect((await loadClubRadio(d, keystore.secrets, [club!])).club).not.toBeNull();
  });

  it("leaves another account's club on this phone as it was", async () => {
    const d = await syncDb();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), keystore.secrets, NOW, USER_ID);
    await syncAllClubs(d, fakeClubApi(), keystore.secrets, NOW + 1, 'another-account');
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member', memberUserId: USER_ID });
  });

  it('rejoins with a new Club QR code after being taken off the roster', async () => {
    const d = await syncDb();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), keystore.secrets, NOW, USER_ID);
    await syncAllClubs(d, fakeClubApi(), keystore.secrets, NOW + 1, USER_ID);
    await joinClubFromLink(d, keystore.secrets, clubJoinUrl(), PHONE_PROFILE, NOW + 2, USER_ID);
    expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...PHONE_PROFILE });
    const api = fakeClubApi();
    await syncAllClubs(d, api, keystore.secrets, NOW + 3, USER_ID);
    expect(api.redeemInvite).toHaveBeenCalledTimes(1);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member', pendingInvite: false });
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  it("scanning the account's own club's code records nothing to redeem for the signed-in account's own club", async () => {
    const d = await syncDb();
    await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), keystore.secrets, NOW);
    await joinClubFromLink(d, keystore.secrets, clubJoinUrl(), PHONE_PROFILE, NOW + 1, USER_ID);
    expect(await loadPendingInvite(d, CLUB_ID)).toBeNull();
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'admin', pendingInvite: false });
  });

  it('scanning a club another account synced here redeems for the signed-in account', async () => {
    const d = await syncDb();
    await syncAllClubs(d, fakeClubApi({ onRoster: true }), keystore.secrets, NOW);
    await joinClubFromLink(
      d,
      keystore.secrets,
      clubJoinUrl(),
      PHONE_PROFILE,
      NOW + 1,
      'another-account',
    );
    expect(await loadPendingInvite(d, CLUB_ID)).toEqual({ token: INVITE_TOKEN, ...PHONE_PROFILE });
  });

  it('keeps the saved key offline and through a role change; drops it once off the roster', async () => {
    const d = await syncDb();
    const sync = (api: ReturnType<typeof fakeClubApi>, at: number) =>
      syncAllClubs(d, api, keystore.secrets, at, USER_ID);
    await sync(fakeClubApi({ onRoster: true, admin: true }), NOW);
    const radioKey = async () =>
      (await loadClubRadio(d, keystore.secrets, await loadClubs(d))).club!.channelSet;
    await sync(fakeClubApi({ onRoster: true, offline: true }), NOW + 1);
    expect(await radioKey()).toBeDefined();
    // A role reported as member (field audit R7): the club channel stays on the radio.
    await sync(fakeClubApi({ onRoster: true }), NOW + 2);
    expect((await loadClubs(d))[0]).toMatchObject({ role: 'member' });
    expect(await radioKey()).toBeDefined();
    // Confirmed off the roster: the admin key goes.
    await sync(fakeClubApi(), NOW + 3);
    expect(await radioKey()).toBeUndefined();
    expect(keystore.secrets.items.has(SECURE_KEYS.clubAdminKeys)).toBe(false);
  });
});

/** The club's key after Reset club key, and its new Club QR code. */
const NEW_KEY = Buffer.from(seededRandom(9)(32)).toString('base64');
const newCode = () => clubJoinUrl(CLUB_ID, INVITE_TOKEN, undefined, NEW_KEY);

/** The club channel this phone's radio would carry now. */
const clubChannelSetOn = async (d: Awaited<ReturnType<typeof syncDb>>) =>
  (await loadClubRadio(d, keystore.secrets, await loadClubs(d))).club!.channelSet;

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  describe('Reset club key: a new Club QR code goes on the radio once the club confirms it', () => {
    it('after a demotion, the new code goes on the radio at the next sync, and stays', async () => {
      const d = await syncDb();
      const sync = (api: ReturnType<typeof fakeClubApi>, at: number) =>
        syncAllClubs(d, api, keystore.secrets, at, USER_ID);
      await sync(fakeClubApi({ onRoster: true, admin: true }), NOW);
      await sync(fakeClubApi({ onRoster: true }), NOW + 1);
      await joinClubFromLink(d, keystore.secrets, newCode(), PHONE_PROFILE, NOW + 2, USER_ID);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(CLUB_CHANNEL_KEY)); // held until confirmed
      await sync(fakeClubApi({ onRoster: true }), NOW + 3);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
      expect(await loadClubKeyChanges(keystore.secrets)).toEqual({});
      await sync(fakeClubApi({ onRoster: true }), NOW + 4);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
    });

    it('an admin scanning the new code keeps the saved key; the sync brings the club’s key', async () => {
      const d = await syncDb();
      const api = fakeClubApi({ onRoster: true, admin: true });
      await syncAllClubs(d, api, keystore.secrets, NOW, USER_ID);
      await api.resetClubKey(CLUB_ID, { channelKey: NEW_KEY });
      await joinClubFromLink(d, keystore.secrets, newCode(), PHONE_PROFILE, NOW + 1, USER_ID);
      expect(await loadAdminClubKeys(keystore.secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
      await syncAllClubs(d, api, keystore.secrets, NOW + 2, USER_ID);
      expect((await loadAdminClubKeys(keystore.secrets))[CLUB_ID]).toBe(NEW_KEY);
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(NEW_KEY));
    });
  });
});

describe('signed in on a phone without the club (e.g. its admin set it up on the web)', () => {
  describe('Reset club key: a new Club QR code goes on the radio once the club confirms it', () => {
    it('a code scanned while a sync waits on the network waits for the next one', async () => {
      const d = await syncDb();
      await syncAllClubs(
        d,
        fakeClubApi({ onRoster: true, admin: true }),
        keystore.secrets,
        NOW,
        USER_ID,
      );
      // Weak signal: the club key request hangs, then fails (a failed read keeps the saved key).
      const api = fakeClubApi({ onRoster: true, admin: true });
      let fail: () => void = () => undefined;
      let asked: () => void = () => undefined;
      const waiting = new Promise<void>((resolve) => (asked = resolve));
      api.getClubSecret.mockImplementation(() => {
        asked();
        return new Promise((_resolve, reject) => (fail = () => reject(new Error('network'))));
      });
      const sync = syncAllClubs(d, api, keystore.secrets, NOW + 1, USER_ID);
      await waiting;
      await joinClubFromLink(d, keystore.secrets, newCode(), PHONE_PROFILE, NOW + 2, USER_ID);
      fail();
      await sync;
      expect(await loadAdminClubKeys(keystore.secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
      expect(await clubChannelSetOn(d)).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
      expect(Object.keys(await loadClubKeyChanges(keystore.secrets))).toEqual([CLUB_ID]);
    });

    it("leaves another club's saved admin key alone", async () => {
      const d = await syncDb();
      const other = '00000000-0000-4000-8000-0000000000b2';
      await syncAllClubs(d, fakeClubApi({ onRoster: true, admin: true }), keystore.secrets, NOW);
      await joinClubFromLink(
        d,
        keystore.secrets,
        clubJoinUrl(other, INVITE_TOKEN, undefined, NEW_KEY),
        PHONE_PROFILE,
        NOW + 1,
      );
      expect(await loadAdminClubKeys(keystore.secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
    });
  });
});
