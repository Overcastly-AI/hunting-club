/**
 * A Club QR code for a club already on this phone under another radio key (security audit
 * 2026-12-14): anyone with a club's id could print one and move its members onto their own key.
 * Such a code is asked about first, by the club's saved name, then held: the radio keeps the
 * saved key until the club redeems the code's invite online. A scan never deletes an admin key.
 */
import { clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import { ClubApiRequestError } from '@huntclub/shared';
import { seededRandom } from '@huntclub/mesh/testing';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { JOIN_CONFIRM_CANCEL } from '../../components/JoinConfirmation';
import { nameCopy } from '../../profile/copy';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import {
  CLUB_CHANNEL_KEY,
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  rosterMember,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl, partyJoinUrl } from '../../test-utils/joinLinks';
import { clubWrapper } from '../../test-utils/clubFixture';
import { clubCopy } from '../copy';
import { JoinClubScreen } from '../JoinClubScreen';
import {
  loadAdminClubKeys,
  loadClubJoinLinks,
  loadClubKeyChanges,
  loadClubRadio,
  loadClubs,
} from '../store';
import { SECURE_KEYS } from '../../storage/secure';
import { holdClubKeyChange, isClubKeyChange, savedClubChannels } from '../clubSecrets';
import { openJoinClub, scannedClubLink } from '../openJoinClub';
import { redeemClubKeyChanges } from '../keyChanges';
import { checkClubCode, joinClubFromLink, syncAllClubs } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-14T12:00:00Z');
const profile = { displayName: 'Max', initials: 'MX' };
const OTHER_KEY = Buffer.from(seededRandom(21)(32)).toString('base64');
/** A code naming Oak Ridge (and calling itself something else) around another key. */
const otherCode = (clubName?: string) => clubJoinUrl(CLUB_ID, 'ef'.repeat(32), clubName, OTHER_KEY);

let secrets = memorySecureStorage();
beforeEach(() => {
  secrets = memorySecureStorage();
});

/** A member's phone with Oak Ridge joined from its own code and synced. */
async function memberPhone() {
  const db = await createMigratedTestDatabase();
  await joinClubFromLink(db, secrets, clubJoinUrl(), profile, NOW, USER_ID);
  await syncAllClubs(db, fakeClubApi(), secrets, NOW, USER_ID);
  const radioKey = async () => (await loadClubRadio(db, secrets, await loadClubs(db))).club!;
  return { db, radioKey };
}

describe('a code with another key for a club already here', () => {
  it('changes nothing on the radio, and holds the code', async () => {
    const { db, radioKey } = await memberPhone();
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 1, USER_ID);
    expect((await radioKey()).channelSet).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
    expect(await loadClubJoinLinks(secrets)).toEqual({ [CLUB_ID]: clubJoinUrl() });
    expect(await loadClubKeyChanges(secrets)).toEqual({
      [CLUB_ID]: { link: otherCode(), ...profile },
    });
  });

  it('goes on the radio once the club redeems its invite', async () => {
    const { db, radioKey } = await memberPhone();
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 1, USER_ID);
    const api = fakeClubApi({ onRoster: true });
    await syncAllClubs(db, api, secrets, NOW + 2, USER_ID);
    expect(api.redeemInvite).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'ef'.repeat(32), ...profile }),
    );
    expect((await radioKey()).channelSet).toEqual(clubChannelSet(OTHER_KEY));
    expect(await loadClubKeyChanges(secrets)).toEqual({});
  });
});

describe('a changed code the club does not confirm', () => {
  it('is dropped, and said, when the club refuses its invite', async () => {
    const { db, radioKey } = await memberPhone();
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 1, USER_ID);
    const api = fakeClubApi({ onRoster: true, redeemRefusal: 'invite_not_found' });
    const { refused } = await syncAllClubs(db, api, secrets, NOW + 2, USER_ID);
    expect(refused).toEqual([{ clubId: CLUB_ID, reason: 'invite_not_found' }]);
    expect((await radioKey()).channelSet).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
    expect(await loadClubKeyChanges(secrets)).toEqual({});
  });

  it("never goes on the radio with another club's invite in it", async () => {
    const { db, radioKey } = await memberPhone();
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 1, USER_ID);
    const api = fakeClubApi({ onRoster: true });
    const elsewhere = {
      ...rosterMember(1, 'Max', 'MX'),
      clubId: '00000000-0000-4000-8000-0000000000e1',
    };
    api.redeemInvite.mockResolvedValue(elsewhere);
    const { refused } = await syncAllClubs(db, api, secrets, NOW + 2, USER_ID);
    expect(refused).toEqual([{ clubId: CLUB_ID, reason: 'invite_not_found' }]);
    expect((await radioKey()).channelSet).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
  });

  it('waits for the next sync when the invite could not be sent', async () => {
    await holdClubKeyChange(secrets, CLUB_ID, { link: otherCode(), ...profile });
    const api = fakeClubApi({ onRoster: true });
    api.redeemInvite.mockRejectedValue(new ClubApiRequestError('network', 0));
    expect(await redeemClubKeyChanges(api, secrets)).toEqual([]);
    expect(Object.keys(await loadClubKeyChanges(secrets))).toEqual([CLUB_ID]);
  });

  it('waits offline for the next sync', async () => {
    const { db, radioKey } = await memberPhone();
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 1, USER_ID);
    await syncAllClubs(db, fakeClubApi({ offline: true }), secrets, NOW + 2, USER_ID);
    expect((await radioKey()).channelSet).toEqual(clubChannelSet(CLUB_CHANNEL_KEY));
    expect(Object.keys(await loadClubKeyChanges(secrets))).toEqual([CLUB_ID]);
  });
});

describe('what the keystore holds', () => {
  /** A code built by hand that this build no longer reads (a custom modem would move the radio). */
  const UNREADABLE = 'huntclub://join?cs=AAAA&club=c-1&invite=abc';

  it('drops a held code that names another club, or no longer reads, as refused', async () => {
    const other = '00000000-0000-4000-8000-0000000000e2';
    await holdClubKeyChange(secrets, other, { link: otherCode(), ...profile });
    await holdClubKeyChange(secrets, CLUB_ID, { link: UNREADABLE, ...profile });
    const api = fakeClubApi({ onRoster: true });
    expect(await redeemClubKeyChanges(api, secrets)).toEqual([
      { clubId: other, reason: 'invite_not_found' },
      { clubId: CLUB_ID, reason: 'invite_not_found' },
    ]);
    expect(api.redeemInvite).not.toHaveBeenCalled();
    expect(await loadClubKeyChanges(secrets)).toEqual({});
  });

  it('never redeems a held entry it cannot read', async () => {
    const held = { [CLUB_ID]: 'not json', other: JSON.stringify({ link: otherCode() }) };
    await secrets.set(SECURE_KEYS.clubKeyChanges, JSON.stringify(held));
    expect(await loadClubKeyChanges(secrets)).toEqual({});
  });

  it('puts no saved code on the radio that this build no longer reads', async () => {
    await secrets.set(SECURE_KEYS.clubJoinLinks, JSON.stringify({ [CLUB_ID]: UNREADABLE }));
    expect(await savedClubChannels(secrets)).toEqual([]);
  });
});

describe("a club admin's saved key", () => {
  it('is never deleted by a scan, whatever the code', async () => {
    const db = await createMigratedTestDatabase();
    await syncAllClubs(db, fakeClubApi({ onRoster: true, admin: true }), secrets, NOW, USER_ID);
    await joinClubFromLink(db, secrets, clubJoinUrl(), profile, NOW + 1, USER_ID);
    await joinClubFromLink(db, secrets, otherCode(), profile, NOW + 2, USER_ID);
    expect(await loadAdminClubKeys(secrets)).toEqual({ [CLUB_ID]: CLUB_CHANNEL_KEY });
  });
});

describe('checkClubCode', () => {
  it('is for Club QR codes only', async () => {
    const db = await createMigratedTestDatabase();
    await expect(checkClubCode(db, secrets, partyJoinUrl())).rejects.toThrow();
    expect(await isClubKeyChange(secrets, decodeJoinUrl(partyJoinUrl()))).toBe(false);
  });

  it('reads a new club, the same code, and a changed one by the saved name', async () => {
    const db = await createMigratedTestDatabase();
    expect(await checkClubCode(db, secrets, otherCode())).toEqual({
      savedName: null,
      codeChanged: false,
    });
    await joinClubFromLink(db, secrets, clubJoinUrl(), profile, NOW, USER_ID);
    await syncAllClubs(db, fakeClubApi(), secrets, NOW, USER_ID);
    expect(await checkClubCode(db, secrets, clubJoinUrl())).toEqual({
      savedName: 'Oak Ridge',
      codeChanged: false,
    });
    expect(await checkClubCode(db, secrets, otherCode('Pine Hollow'))).toEqual({
      savedName: 'Oak Ridge',
      codeChanged: true,
    });
  });
});

describe('a scanned Club QR code on its way to the join screen', () => {
  it('is reached by its handle only while it is the last one scanned', () => {
    openJoinClub(clubJoinUrl());
    openJoinClub(otherCode());
    expect(scannedClubLink(undefined)).toBeNull();
    expect(scannedClubLink('0')).toBeNull();
  });
});

describe('the join screen for a changed code', () => {
  async function scanned(onDone = jest.fn()) {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets },
      () => NOW,
    );
    await joinClubFromLink(db, secrets, clubJoinUrl(), profile, NOW, USER_ID);
    await syncAllClubs(db, fakeClubApi(), secrets, NOW, USER_ID);
    await render(wrap(<JoinClubScreen url={otherCode('Pine Hollow')} onDone={onDone} />));
    return { onDone };
  }

  it('asks first, by the club name saved here, never the name the code claims', async () => {
    await scanned();
    expect(await screen.findByText(clubCopy.join.codeChanged('Oak Ridge'))).toBeTruthy();
    expect(screen.getByText(clubCopy.join.titleFor('Oak Ridge'))).toBeTruthy();
    expect(screen.queryByText(clubCopy.join.titleFor('Pine Hollow'))).toBeNull();
    expect(screen.queryByLabelText(nameCopy.nameLabel)).toBeNull();
  });

  it('Cancel leaves everything as it was', async () => {
    const { onDone } = await scanned();
    await fireEvent.press(await screen.findByRole('button', { name: JOIN_CONFIRM_CANCEL }));
    expect(onDone).toHaveBeenCalled();
    expect(await loadClubKeyChanges(secrets)).toEqual({});
  });

  it('Use this code holds it and says the radio switches once the club confirms it', async () => {
    await scanned();
    await fireEvent.press(await screen.findByRole('button', { name: clubCopy.join.useCode }));
    await fireEvent.changeText(screen.getByLabelText(nameCopy.nameLabel), 'Max');
    await fireEvent.changeText(screen.getByLabelText(nameCopy.initialsLabel), 'mx');
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.join.join }));
    expect(await screen.findByText(clubCopy.join.codeHeld)).toBeTruthy();
    expect(Object.keys(await loadClubKeyChanges(secrets))).toEqual([CLUB_ID]);
    expect(await loadClubJoinLinks(secrets)).toEqual({ [CLUB_ID]: clubJoinUrl() });
  });
});
