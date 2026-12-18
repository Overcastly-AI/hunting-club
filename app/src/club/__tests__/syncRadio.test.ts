// Club sync: invites the club refuses, clubs of another account, the radio's club channels and
// map packs.
import { fakeMapPackFiles } from '../../test-utils/fakeMapPackFiles';
import {
  CLUB_ID,
  INVITE_TOKEN,
  PHONE_PROFILE,
  fakeClubApi,
  mapPack,
} from '../../test-utils/fakeClubApi';
import { keystoreEachTest, NOW, syncDb } from '../../test-utils/clubSync';
import { REFUSED_INVITES } from '../../test-utils/fakeClubOptions';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { SECURE_KEYS } from '../../storage/secure';
import { decodeJoinUrl } from '@huntclub/mesh';
import { APP_FEATURE_LEVEL, ClubApiRequestError } from '@huntclub/shared';
import { entitlementOf } from '../entitlement';
import { loadClubs, loadPendingInvite, loadClubRadio } from '../store';
import { inviteRefusalOf, joinClubFromLink, syncAllClubs, syncMapPacks, syncClub } from '../sync';

const keystore = keystoreEachTest();

describe('an invite the club refuses (owner bug 2026-12-05: a second phone could not join)', () => {
  it.each(REFUSED_INVITES)(
    'reports %s as refused, not as a failure, and keeps the club for the radio',
    async (reason) => {
      const d = await syncDb();
      await joinClubFromLink(d, keystore.secrets, {
        url: clubJoinUrl(),
        profile: PHONE_PROFILE,
        now: NOW,
      });
      const result = await syncAllClubs(
        d,
        fakeClubApi({ redeemRefusal: reason }),
        keystore.secrets,
        NOW,
      );
      expect(result).toEqual({ synced: [], failed: [], refused: [{ clubId: CLUB_ID, reason }] });
      expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: true });
      expect(await loadPendingInvite(d, CLUB_ID)).toEqual({
        token: INVITE_TOKEN,
        ...PHONE_PROFILE,
      });
      const radio = await loadClubRadio(d, keystore.secrets, await loadClubs(d));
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
});

describe('an invite the club refuses (owner bug 2026-12-05: a second phone could not join)', () => {
  it('redeems a new code for the same club once the admin makes one', async () => {
    const d = await syncDb();
    await joinClubFromLink(d, keystore.secrets, {
      url: clubJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    });
    await syncAllClubs(d, fakeClubApi({ redeemRefusal: 'invite_expired' }), keystore.secrets, NOW);
    const fresh = 'cd'.repeat(32);
    await joinClubFromLink(d, keystore.secrets, {
      url: clubJoinUrl(CLUB_ID, fresh),
      profile: PHONE_PROFILE,
      now: NOW + 1,
    });
    const api = fakeClubApi();
    expect(await syncAllClubs(d, api, keystore.secrets, NOW + 2)).toEqual({
      synced: [CLUB_ID],
      failed: [],
      refused: [],
    });
    expect(api.redeemInvite).toHaveBeenCalledWith({
      token: fresh,
      ...PHONE_PROFILE,
      appLevel: APP_FEATURE_LEVEL,
    });
    expect((await loadClubs(d))[0]).toMatchObject({ pendingInvite: false, name: 'Oak Ridge' });
  });
});

it('never asks for a club another account synced on this phone, and keeps it for the radio', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW); // the first account redeems and syncs
  // Signed out, then another account signs in: it belongs to no club.
  const other = fakeClubApi();
  const { failed } = await syncAllClubs(d, other, keystore.secrets, NOW + 1);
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
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  const [club] = await loadClubs(d);
  expect(entitlementOf(club!)).toBeNull();
});

it('gives the radio the club: stands, zones, grace time and the club channels from the link', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  await syncClub(d, fakeClubApi(), CLUB_ID, NOW);
  const { club: radio, hiddenClubChannels } = await loadClubRadio(
    d,
    keystore.secrets,
    await loadClubs(d),
  );
  expect(hiddenClubChannels).toEqual([]);
  expect(radio).toMatchObject({ clubId: CLUB_ID, graceMinutes: 30, zones: [] });
  expect(radio!.stands.map((s) => s.meshId)).toEqual([1, 2]);
  expect(radio!.channelSet).toEqual(decodeJoinUrl(clubJoinUrl()).channelSet);
});

it('leaves the channels out when the saved link is for another club', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  const other = '00000000-0000-4000-8000-0000000000ff';
  await keystore.secrets.set(
    SECURE_KEYS.clubJoinLinks,
    JSON.stringify({ [other]: clubJoinUrl(other) }),
  );
  expect(
    (await loadClubRadio(d, keystore.secrets, await loadClubs(d))).club!.channelSet,
  ).toBeUndefined();
});

it("returns a hidden club's channels only as channels never to use, and no club", async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  // The saved club is hidden from the signed-in account (clubsForAccount listed none).
  expect(await loadClubRadio(d, keystore.secrets, [])).toEqual({
    club: null,
    hiddenClubChannels: [decodeJoinUrl(clubJoinUrl()).channelSet],
  });
});

it('has no club and nothing hidden on a phone without a club', async () => {
  expect(await loadClubRadio(await syncDb(), keystore.secrets, [])).toEqual({
    club: null,
    hiddenClubChannels: [],
  });
});

it('fetches map packs apart from the club sync, and a failed download never throws', async () => {
  const d = await syncDb();
  await joinClubFromLink(d, keystore.secrets, {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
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
