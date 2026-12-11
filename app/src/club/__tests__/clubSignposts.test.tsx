// The Club tab's signposts (UX journeys 2026-12-05, WP5): Invite hunters and Web admin for a
// signed-in club admin (opening the club admin in the browser), Members for everyone (the roster
// synced to the phone, searchable, offline), and the Join screen naming its club. On an in-memory
// database and the fake club API (no network, no native modules).
import { ADMIN_PATH, WEB_DOMAINS } from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  INVITE_TOKEN,
  memorySecureStorage,
  rosterMember,
} from '../../test-utils/fakeClubApi';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { JoinClubScreen } from '../JoinClubScreen';
import { MEMBER_SEARCH_FROM, searchMembers, type LocalMember } from '../members';
import { MembersScreen } from '../MembersScreen';
import { boardCopy } from '../../board/copy';
import { BOARD_ROUTE, MEMBERS_ROUTE } from '../routes';
import { loadClubs } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-05T12:00:00Z');
const copy = clubCopy.section;
const PROFILE = { displayName: 'Max', initials: 'MX' };

/** The rest of a long roster: enough hunters that Members offers its search field. */
const OTHERS = [
  rosterMember(1, 'Dale Burke', 'DB', 'admin'),
  rosterMember(2, 'Ruth King', 'RK'),
  rosterMember(3, 'Sam Lowe', 'SL', 'guest'),
  rosterMember(4, 'Ann Price', 'AP'),
  rosterMember(5, 'Bo Grant', 'BG'),
  rosterMember(6, 'Cy Hall', 'CH'),
  rosterMember(7, 'Di Moss', 'DM'),
];

/** A phone that joined the club from its Club QR code, then synced while signed in. */
async function syncedClub(
  options: { admin?: boolean; others?: typeof OTHERS; featuresUntil?: string } = {},
) {
  const online = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z', ...options });
  const setup = await clubWrapper(
    { session: fakeSession(true), api: online, secrets: memorySecureStorage() },
    () => NOW,
  );
  await joinClubFromLink(setup.db, memorySecureStorage(), clubJoinUrl(), PROFILE, NOW);
  await syncClub(setup.db, online, CLUB_ID, NOW);
  return setup;
}

/** The same phone with no signal: the provider's sync on open reaches nothing. */
async function offlineWrap(db: Awaited<ReturnType<typeof syncedClub>>['db']) {
  const offline = fakeClubApi({ offline: true });
  const { wrap } = await clubWrapper(
    { session: fakeSession(true), api: offline, secrets: memorySecureStorage() },
    () => NOW,
    db,
  );
  return { offline, wrap };
}

beforeEach(() => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('Club tab rows', () => {
  it('a signed-in admin sees Members, Invite hunters and Web admin', async () => {
    const { wrap } = await syncedClub({ admin: true });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.memberCount(1))).toBeTruthy();
    expect(screen.getByRole('button', { name: `${copy.invite}. ${copy.inviteHint}` })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: `${copy.webAdmin}. ${copy.webAdminHint}` }),
    ).toBeTruthy();
  });

  it('a member sees Members but neither admin row', async () => {
    const { wrap } = await syncedClub({ others: OTHERS });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.memberCount(OTHERS.length + 1))).toBeTruthy();
    expect(screen.queryByText(copy.invite)).toBeNull();
    expect(screen.queryByText(copy.webAdmin)).toBeNull();
  });

  it('a club not synced yet has no Members row and no admin rows', async () => {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), PROFILE, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.pending)).toBeTruthy();
    expect(screen.queryByText(copy.members)).toBeNull();
    expect(screen.queryByText(copy.invite)).toBeNull();
  });

  it("Invite hunters opens the web admin's Roster, Web admin its home, in the browser", async () => {
    const { wrap } = await syncedClub({ admin: true });
    await render(wrap(<ClubSection now={() => NOW} />));
    const home = `https://${WEB_DOMAINS.dev}${ADMIN_PATH}`;
    await fireEvent.press(await screen.findByText(copy.invite));
    expect(Linking.openURL).toHaveBeenLastCalledWith(`${home}#/roster`);
    await fireEvent.press(screen.getByText(copy.webAdmin));
    expect(Linking.openURL).toHaveBeenLastCalledWith(home);
  });

  it('Members opens the club roster', async () => {
    const { wrap } = await syncedClub();
    await render(wrap(<ClubSection now={() => NOW} />));
    await fireEvent.press(await screen.findByText(copy.members));
    expect(router.push).toHaveBeenCalledWith({
      pathname: MEMBERS_ROUTE,
      params: { clubId: CLUB_ID },
    });
  });
});

/** The club's plan ran out before NOW: club features are paused. */
const LAPSED = '2026-11-01T00:00:00.000Z';
const boardRow = () =>
  screen.queryByRole('button', { name: `${boardCopy.title}. ${boardCopy.entryHint}` });

describe('Clubhouse board row', () => {
  it('shows for a club admin while the plan is on, and opens Board mode', async () => {
    const { wrap } = await syncedClub({ admin: true });
    await render(wrap(<ClubSection now={() => NOW} />));
    await screen.findByText(copy.memberCount(1));
    await fireEvent.press(boardRow()!);
    expect(router.push).toHaveBeenCalledWith(BOARD_ROUTE);
  });

  it('shows for the admin offline too: the plan is the one cached at the last sync', async () => {
    const { db } = await syncedClub({ admin: true });
    const { offline, wrap } = await offlineWrap(db);
    await render(wrap(<ClubSection now={() => NOW} />));
    await waitFor(() => expect(offline.listMyClubs).toHaveBeenCalled());
    expect(boardRow()).toBeTruthy();
  });

  it('never shows for a member, plan on', async () => {
    const { wrap } = await syncedClub();
    await render(wrap(<ClubSection now={() => NOW} />));
    await screen.findByText(copy.memberCount(1));
    expect(boardRow()).toBeNull();
    expect(screen.queryByText(boardCopy.title)).toBeNull();
  });

  it('does not show for an admin once the plan has lapsed, nor for a member', async () => {
    for (const admin of [true, false]) {
      const { wrap } = await syncedClub({ admin, featuresUntil: LAPSED });
      const { unmount } = await render(wrap(<ClubSection now={() => NOW} />));
      expect(await screen.findByText(copy.featuresClosed)).toBeTruthy();
      expect(boardRow()).toBeNull();
      await unmount();
    }
  });
});

describe('Members', () => {
  it('lists the synced roster by name with roles, offline', async () => {
    const { db } = await syncedClub({ others: OTHERS.slice(0, 2) });
    const { offline, wrap } = await offlineWrap(db);
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    expect(await screen.findByText(copy.memberCount(3))).toBeTruthy();
    for (const name of ['Dale Burke', 'Max', 'Ruth King'])
      expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByLabelText(`Dale Burke. ${copy.role.admin}`)).toBeTruthy();
    expect(screen.getByLabelText(`Ruth King. ${copy.role.member}`)).toBeTruthy();
    // A short roster needs no search field.
    expect(screen.queryByLabelText(clubCopy.members.search)).toBeNull();
    await waitFor(() => expect(offline.listMyClubs).toHaveBeenCalled());
    expect(offline.listMembers).not.toHaveBeenCalled();
  });

  it('searches a long roster by name or initials, offline', async () => {
    const { db } = await syncedClub({ others: OTHERS });
    const { wrap } = await offlineWrap(db);
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    const search = await screen.findByLabelText(clubCopy.members.search);
    await fireEvent.changeText(search, 'ruth');
    expect(screen.getByText('Ruth King')).toBeTruthy();
    expect(screen.queryByText('Dale Burke')).toBeNull();
    expect(screen.getByText(copy.memberCount(1))).toBeTruthy();
    await fireEvent.changeText(search, 'SL');
    expect(screen.getByText('Sam Lowe')).toBeTruthy();
    expect(screen.getByLabelText(`Sam Lowe. ${copy.role.guest}`)).toBeTruthy();
    await fireEvent.changeText(search, 'zed');
    expect(screen.getByText(clubCopy.members.noMatch('zed'))).toBeTruthy();
  });

  it('says how to load the roster when none is saved on this phone', async () => {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), PROFILE, NOW);
    const onDone = jest.fn();
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={onDone} />));
    expect(await screen.findByText(clubCopy.members.empty)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.members.done }));
    expect(onDone).toHaveBeenCalled();
  });

  it('search matches every word typed, in any case', () => {
    const roster: LocalMember[] = OTHERS.map(({ userId, displayName, initials, role }) => ({
      userId,
      displayName,
      initials,
      role,
    }));
    expect(roster.length + 1).toBe(MEMBER_SEARCH_FROM);
    expect(searchMembers(roster, '  ').map((m) => m.displayName)).toHaveLength(roster.length);
    expect(searchMembers(roster, 'DALE b').map((m) => m.displayName)).toEqual(['Dale Burke']);
    expect(searchMembers(roster, 'ch').map((m) => m.displayName)).toEqual(['Cy Hall']);
  });
});

describe('Join screen', () => {
  const services = () => ({
    session: fakeSession(false),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });

  it('names the club the Club QR code is for, and the Club tab shows it before any sync', async () => {
    const { db, wrap } = await clubWrapper(services(), () => NOW);
    const url = clubJoinUrl(CLUB_ID, INVITE_TOKEN, 'Oak Ridge Hunt Club');
    await render(wrap(<JoinClubScreen url={url} onDone={jest.fn()} />));
    expect(
      await screen.findByRole('header', { name: clubCopy.join.titleFor('Oak Ridge Hunt Club') }),
    ).toBeTruthy();
    await joinClubFromLink(db, memorySecureStorage(), url, PROFILE, NOW);
    expect((await loadClubs(db)).map((c) => c.name)).toEqual(['Oak Ridge Hunt Club']);
  });

  it('a Club QR code with no club name keeps the plain title', async () => {
    const { wrap } = await clubWrapper(services(), () => NOW);
    await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
    expect(await screen.findByRole('header', { name: clubCopy.join.title })).toBeTruthy();
  });
});
