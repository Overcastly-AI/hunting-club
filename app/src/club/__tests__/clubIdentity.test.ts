// Field audit R8: clubs are told apart by id, never by name. Two dev clubs are both called
// "UAT Test Club"; the radio must hunt with the one picked, with that club's own channels.
import { clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { SECURE_KEYS } from '../../storage/secure';
import { INVITE_TOKEN, memorySecureStorage } from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  loadClubJoinLinks,
  loadClubRadio,
  loadClubs,
  loadRadioClubId,
  radioClubOf,
  saveRadioClubId,
} from '../store';
import { joinClubFromLink } from '../sync';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const profile = { displayName: 'Max', initials: 'MX' };
const NAME = 'UAT Test Club';
// The two dev clubs' ids (STATUS: Requests #9 and #12), and a radio key each.
const CLUB_A = '04f40d22-0000-4000-8000-000000000009';
const CLUB_B = '045585cf-0000-4000-8000-000000000012';
const key = (seed: number) => Buffer.from(seededRandom(seed)(32)).toString('base64');
const KEY_A = key(21);
const KEY_B = key(22);
const linkA = clubJoinUrl(CLUB_A, INVITE_TOKEN, NAME, KEY_A);
const linkB = clubJoinUrl(CLUB_B, INVITE_TOKEN, NAME, KEY_B);

async function phone() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return { db, secrets: memorySecureStorage() };
}

async function radioOf(p: Awaited<ReturnType<typeof phone>>) {
  return loadClubRadio(p.db, p.secrets, await loadClubs(p.db));
}

describe('two clubs with the same name', () => {
  it('keeps both Club QR links, and the radio hunts with the club joined last', async () => {
    const p = await phone();
    await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW });
    await joinClubFromLink(p.db, p.secrets, { url: linkB, profile, now: NOW + 1 });

    expect(await loadClubJoinLinks(p.secrets)).toEqual({ [CLUB_A]: linkA, [CLUB_B]: linkB });
    expect((await loadClubs(p.db)).map((c) => [c.name, c.id])).toEqual([
      [NAME, CLUB_B], // same name: then by id, the same order on every phone
      [NAME, CLUB_A],
    ]);
    expect(await loadRadioClubId(p.db)).toBe(CLUB_B);
    const { club, hiddenClubChannels } = await radioOf(p);
    expect(club?.clubId).toBe(CLUB_B);
    expect(club?.channelSet).toEqual(clubChannelSet(KEY_B));
    expect(hiddenClubChannels).toEqual([]);
  });

  it('follows the club picked by id, with that club’s own channels', async () => {
    const p = await phone();
    await joinClubFromLink(p.db, p.secrets, { url: linkB, profile, now: NOW });
    await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW + 1 });
    await saveRadioClubId(p.db, CLUB_B);

    const { club } = await radioOf(p);
    expect(club?.clubId).toBe(CLUB_B);
    expect(club?.channelSet).toEqual(decodeJoinUrl(linkB).channelSet);
  });

  it('keeps the picked club when a sync renames the other one ahead of it', async () => {
    const p = await phone();
    await joinClubFromLink(p.db, p.secrets, { url: linkB, profile, now: NOW });
    await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW + 1 });
    await p.db.runAsync("UPDATE groups SET name = 'AAA first' WHERE id = ?", CLUB_B);

    expect((await loadClubs(p.db))[0]?.id).toBe(CLUB_B);
    expect((await radioOf(p)).club?.clubId).toBe(CLUB_A);
  });
});

describe('radioClubOf', () => {
  const clubs = [{ id: CLUB_B }, { id: CLUB_A }];

  it('is the picked club when it is listed, else the first listed', () => {
    expect(radioClubOf(clubs, CLUB_A)?.id).toBe(CLUB_A);
    // Picked, but hidden from this account (another account's club): the first of this one's.
    expect(radioClubOf(clubs, 'another-account-club')?.id).toBe(CLUB_B);
    expect(radioClubOf(clubs, null)?.id).toBe(CLUB_B);
    expect(radioClubOf([], CLUB_A)).toBeUndefined();
  });
});

describe('a Club QR link saved before links were kept per club', () => {
  it('still gives its club the channels', async () => {
    const p = await phone();
    await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW });
    p.secrets.items.clear();
    await p.secrets.set(SECURE_KEYS.legacyClubJoinLink, linkA);

    expect((await radioOf(p)).club?.channelSet).toEqual(clubChannelSet(KEY_A));
  });

  it('moves in with the others when another club is joined, so neither is lost', async () => {
    const p = await phone();
    await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW });
    p.secrets.items.clear();
    await p.secrets.set(SECURE_KEYS.legacyClubJoinLink, linkA);
    await joinClubFromLink(p.db, p.secrets, { url: linkB, profile, now: NOW + 1 });

    expect(p.secrets.items.has(SECURE_KEYS.legacyClubJoinLink)).toBe(false);
    expect(await loadClubJoinLinks(p.secrets)).toEqual({ [CLUB_A]: linkA, [CLUB_B]: linkB });
  });
});

it('gives a hidden club’s channels as never to use, whichever club the radio hunts with', async () => {
  const p = await phone();
  await joinClubFromLink(p.db, p.secrets, { url: linkA, profile, now: NOW });
  await joinClubFromLink(p.db, p.secrets, { url: linkB, profile, now: NOW + 1 });
  // Only club A is listed for the signed-in account.
  const listed = (await loadClubs(p.db)).filter((c) => c.id === CLUB_A);

  const { club, hiddenClubChannels } = await loadClubRadio(p.db, p.secrets, listed);
  expect(club?.clubId).toBe(CLUB_A);
  expect(hiddenClubChannels).toEqual([clubChannelSet(KEY_B)]);
});
