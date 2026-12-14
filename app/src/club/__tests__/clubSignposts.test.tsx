// The Club tab's signposts (UX journeys 2026-12-05, WP5): Invite hunters and Web admin for a
// signed-in club admin (opening the club admin in the browser), Members for everyone (the roster
// synced to the phone, searchable, offline), and the Join screen naming its club. On an in-memory
// database and the fake club API (no network, no native modules).
import {
  ADMIN_PATH,
  ENTITLED_SUBSCRIPTION_STATUSES,
  GUEST_PASS_LENGTHS,
  isEntitledStatus,
  lastAdminBlock,
  MEMBER_ACTIONS,
  NO_CONNECTION,
  SUBSCRIPTION_STATUSES,
  WEB_DOMAINS,
} from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { hitHeight } from '../../test-utils/a11yAudit';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  INVITE_TOKEN,
  memorySecureStorage,
  rosterMember,
} from '../../test-utils/fakeClubApi';
import { type FakeClubOptions } from '../../test-utils/fakeClubOptions';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { JoinClubScreen } from '../JoinClubScreen';
import { MEMBER_SEARCH_FROM, searchMembers, type LocalMember } from '../members';
import { MembersScreen } from '../MembersScreen';
import { boardCopy } from '../../board/copy';
import { sizes } from '../../theme';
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
  options: Pick<FakeClubOptions, 'admin' | 'others' | 'featuresUntil' | 'planStatus'> = {},
) {
  const online = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z', ...options });
  const setup = await clubWrapper(
    { session: fakeSession(true), api: online, secrets: memorySecureStorage() },
    () => NOW,
  );
  await joinClubFromLink(setup.db, memorySecureStorage(), clubJoinUrl(), PROFILE, NOW);
  await syncClub(setup.db, online, CLUB_ID, NOW);
  return { ...setup, online };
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
    // Tagged as the app's links (src=app), so a Checkout started there says where it came from.
    const home = `https://${WEB_DOMAINS.dev}${ADMIN_PATH}?src=app`;
    await fireEvent.press(await screen.findByText(copy.invite));
    expect(Linking.openURL).toHaveBeenLastCalledWith(`${home}#/roster`);
    await fireEvent.press(screen.getByText(copy.webAdmin));
    expect(Linking.openURL).toHaveBeenLastCalledWith(home);
  });
});

describe('Club tab rows', () => {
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
const lockedLabel = (detail: string) => `${boardCopy.title}, ${boardCopy.locked}. ${detail}`;
/** Words of a purchase or checkout: never in the app (payments stay on the web). */
const PURCHASE_WORDS = /buy|checkout|check out|subscribe|upgrade|purchase|start (a |your )?trial/i;

/** A locked board row: one element, not a button, a tap target tall, and no way to pay. */
function expectLocked(detail: string) {
  const row = screen.getByLabelText(lockedLabel(detail));
  expect(hitHeight(row)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  expect(boardRow()).toBeNull();
  expect(screen.queryByRole('button', { name: new RegExp(boardCopy.title) })).toBeNull();
  expect(screen.queryByText(PURCHASE_WORDS)).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
}

describe('Clubhouse board row, plan on', () => {
  // Each plan state the club API signs as on (SPEC "Clubs and subscriptions"): a comp plan is
  // one of these too, as the phone only ever sees the signed entitlement.
  it.each(ENTITLED_SUBSCRIPTION_STATUSES)(
    'plan %s: open for a member and an admin, one tap to Board mode',
    async (planStatus) => {
      for (const admin of [false, true]) {
        jest.mocked(router.push).mockClear();
        const { wrap } = await syncedClub({ admin, planStatus });
        const { unmount } = await render(wrap(<ClubSection now={() => NOW} />));
        await screen.findByText(copy.memberCount(1));
        const row = boardRow()!;
        expect(hitHeight(row)).toBeGreaterThanOrEqual(sizes.minTapTarget);
        await fireEvent.press(row);
        expect(router.push).toHaveBeenCalledTimes(1);
        expect(router.push).toHaveBeenCalledWith(BOARD_ROUTE);
        await unmount();
      }
    },
  );

  it('opens for a member offline too: the plan is the signed one cached at the last sync', async () => {
    const { db } = await syncedClub();
    const { offline, wrap } = await offlineWrap(db);
    await render(wrap(<ClubSection now={() => NOW} />));
    await waitFor(() => expect(offline.listMyClubs).toHaveBeenCalled());
    await fireEvent.press(boardRow()!);
    expect(router.push).toHaveBeenCalledWith(BOARD_ROUTE);
  });
});

describe('Clubhouse board row, locked', () => {
  // Every status the club API does not sign as on, and an entitled plan past its grace: paused.
  const lapsed = SUBSCRIPTION_STATUSES.filter((status) => !isEntitledStatus(status));
  it.each([
    ...lapsed.map((planStatus) => ({ planStatus, featuresUntil: '2027-09-01T00:00:00.000Z' })),
    { planStatus: 'active' as const, featuresUntil: LAPSED },
  ])(
    'plan $planStatus until $featuresUntil: locked as paused, for admin and member',
    async (plan) => {
      for (const admin of [true, false]) {
        const { wrap } = await syncedClub({ admin, ...plan });
        const { unmount } = await render(wrap(<ClubSection now={() => NOW} />));
        expect(await screen.findByText(copy.featuresClosed)).toBeTruthy();
        expectLocked(boardCopy.lockedPaused);
        await unmount();
      }
    },
  );

  it('a free hunter (no club) sees it locked as a club plan feature, with no way to pay', async () => {
    const { wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.none)).toBeTruthy();
    expectLocked(boardCopy.lockedClubPlan);
  });

  it('a club joined on the radio, not signed in yet, shows it locked as a club plan feature', async () => {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), PROFILE, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.pending)).toBeTruthy();
    expectLocked(boardCopy.lockedClubPlan);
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
});

describe('Members', () => {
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

/** Ruth's row, as screen readers name it. */
const ruthRow = () => screen.getByLabelText(`Ruth King. ${copy.role.member}`);

/** Opens a member's actions from their row; resolves once the sheet shows their name. */
async function openActions(row: () => ReturnType<typeof screen.getByLabelText>, name: string) {
  await screen.findByText(copy.memberCount(3));
  await fireEvent.press(row());
  return screen.findByRole('header', { name });
}

describe.each(PHONE_OSES)("Members: a club admin's member actions (%s)", (os) => {
  asPhoneInEachTest(os);

  it("opens the member's actions from their row, and changes them to a guest for a week", async () => {
    const { wrap, online } = await syncedClub({ admin: true, others: OTHERS.slice(0, 2) });
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    await openActions(ruthRow, 'Ruth King');
    expect(ruthRow().props.accessibilityHint).toBe(clubCopy.members.actionsHint);
    for (const label of [MEMBER_ACTIONS.changeRole, MEMBER_ACTIONS.editName, MEMBER_ACTIONS.remove])
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    expect(screen.getByText(MEMBER_ACTIONS.needsSignal)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.changeRole }));
    await screen.findByRole('header', { name: MEMBER_ACTIONS.roleTitle('Ruth King') });
    expect(screen.queryByText(MEMBER_ACTIONS.passEnds)).toBeNull();
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(`^${copy.role.guest}\\.`) }),
    );
    expect(screen.getByText(MEMBER_ACTIONS.passEnds)).toBeTruthy();
    for (const { label } of GUEST_PASS_LENGTHS)
      expect(screen.getByRole('radio', { name: new RegExp(`^${label}\\.`) })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.saveRole }));

    expect(await screen.findByText(MEMBER_ACTIONS.roleChanged)).toBeTruthy();
    expect(screen.getByText(MEMBER_ACTIONS.nowRole('Ruth King', 'guest'))).toBeTruthy();
    const [, userId, access] = online.setMemberAccess.mock.calls[0]!;
    expect(userId).toBe(OTHERS[1]!.userId);
    expect(access.role).toBe('guest');
    // A week: today and six more days, to the end of the last.
    const ends = new Date(access.expiresAt!);
    const today = new Date();
    expect(Math.round((ends.getTime() - today.getTime()) / 86_400_000)).toBeGreaterThanOrEqual(6);
    expect(ends.getHours()).toBe(23);
    // The roster here follows the change (a sync after it).
    expect(await screen.findByLabelText(`Ruth King. ${copy.role.guest}`)).toBeTruthy();
  });
});

describe.each(PHONE_OSES)("Members: a club admin's member actions (%s)", (os) => {
  asPhoneInEachTest(os);

  it('renames a member with the one name form, and removes one after a confirm that names them', async () => {
    const { wrap, online } = await syncedClub({ admin: true, others: OTHERS.slice(0, 2) });
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    await openActions(ruthRow, 'Ruth King');
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.editName }));
    await screen.findByRole('header', { name: MEMBER_ACTIONS.nameTitle('Ruth King') });
    expect(screen.getByDisplayValue('Ruth King')).toBeTruthy();
    await fireEvent.changeText(screen.getByDisplayValue('Ruth King'), 'Ruth Kingsley');
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.saveName }));
    expect(await screen.findByText(MEMBER_ACTIONS.nameSaved)).toBeTruthy();
    expect(online.updateMemberProfile).toHaveBeenCalledWith(
      CLUB_ID,
      OTHERS[1]!.userId,
      expect.objectContaining({ displayName: 'Ruth Kingsley' }),
    );

    const row = await screen.findByLabelText(`Ruth Kingsley. ${copy.role.member}`);
    await fireEvent.press(row);
    await fireEvent.press(await screen.findByRole('button', { name: MEMBER_ACTIONS.remove }));
    expect(
      await screen.findByRole('header', { name: MEMBER_ACTIONS.removeTitle('Ruth Kingsley') }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.remove }));
    expect(await screen.findByText(MEMBER_ACTIONS.offRoster('Ruth Kingsley'))).toBeTruthy();
    expect(online.removeMember).toHaveBeenCalledWith(CLUB_ID, OTHERS[1]!.userId);
    await waitFor(() => expect(screen.queryByText('Ruth Kingsley')).toBeNull());
  });
});

describe.each(PHONE_OSES)("Members: a club admin's member actions (%s)", (os) => {
  asPhoneInEachTest(os);

  it('never demotes or removes the last admin: it says why, and asks the club nothing', async () => {
    // This phone's account (Max) is the only admin.
    const others = [OTHERS[1]!];
    const { wrap, online } = await syncedClub({ admin: true, others });
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    await screen.findByText(copy.memberCount(2));
    await fireEvent.press(screen.getByLabelText(`Max. ${copy.role.admin}`));
    await fireEvent.press(await screen.findByRole('button', { name: MEMBER_ACTIONS.changeRole }));
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(`^${copy.role.member}\\.`) }),
    );
    const max = { role: 'admin' as const, displayName: 'Max' };
    const demote = lastAdminBlock([max], max, { kind: 'role', role: 'member' })!;
    expect(screen.getByText(demote)).toBeTruthy();
    const save = screen.getByRole('button', { name: MEMBER_ACTIONS.saveRole });
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(save);
    expect(online.setMemberAccess).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: clubCopy.members.back }));
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.remove }));
    expect(screen.getByText(lastAdminBlock([max], max, { kind: 'remove' })!)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.remove }));
    expect(online.removeMember).not.toHaveBeenCalled();
  });

  it('says plainly when there is no signal, and keeps the change to try again', async () => {
    const { db } = await syncedClub({ admin: true, others: OTHERS.slice(0, 2) });
    const { offline, wrap } = await offlineWrap(db);
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    await openActions(ruthRow, 'Ruth King');
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.changeRole }));
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(`^${copy.role.admin}\\.`) }),
    );
    await fireEvent.press(screen.getByRole('button', { name: MEMBER_ACTIONS.saveRole }));
    expect(await screen.findByText(NO_CONNECTION)).toBeTruthy();
    expect(offline.setMemberAccess).toHaveBeenCalled();
    // Still on Change role, with Ruth as she was.
    expect(
      screen.getByRole('header', { name: MEMBER_ACTIONS.roleTitle('Ruth King') }),
    ).toBeTruthy();
  });
});

describe.each(PHONE_OSES)("Members: a club admin's member actions (%s)", (os) => {
  asPhoneInEachTest(os);

  it('gives a member no member actions: a row opens nothing', async () => {
    const { wrap } = await syncedClub({ admin: false, others: OTHERS.slice(0, 2) });
    await render(wrap(<MembersScreen clubId={CLUB_ID} onDone={jest.fn()} />));
    await screen.findByText(copy.memberCount(3));
    expect(ruthRow().props.accessibilityHint).toBeUndefined();
    expect(screen.queryByRole('button', { name: /^Ruth King/ })).toBeNull();
    expect(screen.queryByText(MEMBER_ACTIONS.needsSignal)).toBeNull();
    expect(screen.queryByRole('button', { name: MEMBER_ACTIONS.changeRole })).toBeNull();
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
