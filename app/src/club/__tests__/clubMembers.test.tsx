// Members on the Club tab (UX journeys 2026-12-05, WP5): the roster synced to the phone,
// searchable and offline, and a club admin's member actions on both phones.
import {
  GUEST_PASS_LENGTHS,
  lastAdminBlock,
  MEMBER_ACTIONS,
  NO_CONNECTION,
} from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  clubSignpostHooks,
  NOW,
  offlineWrap,
  OTHERS,
  syncedClub,
} from '../../test-utils/clubRoster';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  PHONE_PROFILE,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { clubCopy } from '../copy';
import { MEMBER_SEARCH_FROM, searchMembers, type LocalMember } from '../members';
import { MembersScreen } from '../MembersScreen';
import { joinClubFromLink } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const copy = clubCopy.section;

clubSignpostHooks();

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
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    });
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
