// The UI Director's member jobs on the web admin: A09 remove a member and A10 change a role or a
// guest pass (Roster: each row's actions menu and the member's sheet). Every job runs through
// visible, labelled controls against the fake club service. A11: revokeInvite.test.tsx; A22:
// yourName.test.tsx.
import {
  DATE_PROBLEMS,
  DAY_MS,
  guestPassDays,
  lastAdminBlock,
  MEMBER_ACTIONS,
  memberActionProblem,
  NO_CONNECTION,
  ClubApiRequestError,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { asMember, fakeClubClient, sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { pressMenuTrigger } from '../testing/shell';

import { DALE, RUTH } from '../testing/roster';
import { toastSays } from '../testing/toasts';

/** Opens a member's actions menu from their row's ellipsis button. */
async function openMemberMenu(name: string) {
  pressMenuTrigger(await screen.findByRole('button', { name: MEMBER_ACTIONS.menu(name) }));
  return screen.findByRole('menu');
}

/** Picks one of a member's actions from their row's menu; resolves to the dialog it opens. */
async function memberAction(name: string, item: string, role = 'dialog') {
  fireEvent.click(within(await openMemberMenu(name)).getByRole('menuitem', { name: item }));
  return screen.findByRole(role);
}

/** The roster's row for `name`, as its table row. */
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

const member = (data: MemoryClubData, name: string) =>
  data.members.find((m) => m.displayName === name);

describe('Roster member actions (A09, A10): the menu', () => {
  it('gives every row a 44 px actions menu named for its member, with the three actions', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    for (const name of [DALE, RUTH, 'Sam Ortiz']) {
      const button = await screen.findByRole('button', { name: MEMBER_ACTIONS.menu(name) });
      expect(button.className).toMatch(/\bsize-11\b/);
    }
    const menu = await openMemberMenu(RUTH);
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual([MEMBER_ACTIONS.changeRole, MEMBER_ACTIONS.editName, MEMBER_ACTIONS.remove]);
    expect(
      within(menu)
        .getByRole('menuitem', { name: MEMBER_ACTIONS.remove })
        .getAttribute('data-variant'),
    ).toBe('destructive');
  });
});

describe('Roster member actions (A09, A10): changing a role', () => {
  it('changes a member to a guest with a pass end date, then says so in a toast', async () => {
    const data = sampleData();
    await renderSignedIn(data, '#/roster');
    const dialog = await memberAction(RUTH, MEMBER_ACTIONS.changeRole);
    expect(within(dialog).getByRole('heading', { name: MEMBER_ACTIONS.roleTitle(RUTH) }));
    const radios = within(dialog).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('value'))).toEqual(['admin', 'member', 'guest']);
    expect(
      within(dialog)
        .getByRole('radio', { name: /^Member/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    // No pass to pick until Guest is chosen.
    expect(within(dialog).queryByLabelText(MEMBER_ACTIONS.passEnds)).toBeNull();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Guest/ }));
    const ends = within(dialog).getByLabelText<HTMLInputElement>(MEMBER_ACTIONS.passEnds);
    const { first, last } = guestPassDays(new Date());
    expect([ends.min, ends.max]).toEqual([first, last]);
    const day = new Date(Date.now() + 10 * DAY_MS);
    const picked = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    fireEvent.change(ends, { target: { value: picked } });
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveRole }));

    await toastSays(MEMBER_ACTIONS.roleChanged);
    expect(screen.getByText(MEMBER_ACTIONS.nowRole(RUTH, 'guest'))).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const ruth = member(data, RUTH)!;
    expect(ruth.role).toBe('guest');
    expect(new Date(ruth.expiresAt!).getDate()).toBe(day.getDate());
    expect(within(row(RUTH).closest('tr')!).getByText(/^Guest until/)).toBeTruthy();
  });
});

describe('Roster member actions (A09, A10): the rules', () => {
  it('holds a guest pass to the shared one-year rule before calling the club service', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const setAccess = vi.spyOn(client, 'setMemberAccess');
    await renderSignedIn(data, '#/roster', client);
    const dialog = await memberAction(RUTH, MEMBER_ACTIONS.changeRole);
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Guest/ }));
    fireEvent.change(within(dialog).getByLabelText(MEMBER_ACTIONS.passEnds), {
      target: { value: '2099-01-01' },
    });
    expect(within(dialog).getByText(DATE_PROBLEMS.guestPassTooLong)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveRole }));
    expect(setAccess).not.toHaveBeenCalled();
    expect(member(data, RUTH)!.role).toBe('member');
  });

  it('blocks demoting the last admin with the reason, and never asks the club service', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const setAccess = vi.spyOn(client, 'setMemberAccess');
    await renderSignedIn(data, '#/roster', client);
    const dialog = await memberAction(DALE, MEMBER_ACTIONS.changeRole);
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Member/ }));
    const reason = lastAdminBlock(data.members, member(data, DALE)!, {
      kind: 'role',
      role: 'member',
    })!;
    expect(within(dialog).getByRole('alert').textContent).toBe(reason);
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveRole }));
    expect(setAccess).not.toHaveBeenCalled();
    expect(member(data, DALE)!.role).toBe('admin');
    // Choosing Admin again clears it.
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Admin/ }));
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });
});

describe('Roster member actions (A09, A10): removing', () => {
  it('blocks removing the last admin with the reason; only Keep them is offered', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const remove = vi.spyOn(client, 'removeMember');
    await renderSignedIn(data, '#/roster', client);
    const dialog = await memberAction(DALE, MEMBER_ACTIONS.remove, 'alertdialog');
    expect(within(dialog).getByRole('alert').textContent).toBe(
      lastAdminBlock(data.members, member(data, DALE)!, { kind: 'remove' }),
    );
    const confirm = within(dialog).getByRole('button', { name: MEMBER_ACTIONS.remove });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.keep }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(remove).not.toHaveBeenCalled();
    expect(member(data, DALE)).toBeTruthy();
  });

  it('removes a member after a confirm that names them, with a toast', async () => {
    const data = sampleData();
    await renderSignedIn(data, '#/roster');
    const dialog = await memberAction(RUTH, MEMBER_ACTIONS.remove, 'alertdialog');
    expect(within(dialog).getByRole('heading', { name: MEMBER_ACTIONS.removeTitle(RUTH) }));
    for (const effect of MEMBER_ACTIONS.removeEffects)
      expect(within(dialog).getByText(effect)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.remove }));
    await toastSays(MEMBER_ACTIONS.removed);
    expect(screen.getByText(MEMBER_ACTIONS.offRoster(RUTH))).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: new RegExp(`^${RUTH}`) })).toBeNull(),
    );
    expect(member(data, RUTH)).toBeUndefined();
  });
});

describe("Roster member actions (A09, A10): the member's sheet", () => {
  it("opens a member's sheet from their row, with the same actions; Edit name saves", async () => {
    const data = sampleData();
    await renderSignedIn(data, '#/roster');
    fireEvent.click(row(RUTH));
    const sheet = await screen.findByRole('dialog', { name: new RegExp(RUTH) });
    expect(within(sheet).getByText('3FE10B7D', { exact: false })).toBeTruthy();
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent)
        .filter((t) => t),
    ).toEqual([MEMBER_ACTIONS.changeRole, MEMBER_ACTIONS.editName, MEMBER_ACTIONS.remove]);
    fireEvent.click(within(sheet).getByRole('button', { name: MEMBER_ACTIONS.editName }));
    const dialog = await screen.findByRole('dialog', { name: MEMBER_ACTIONS.nameTitle(RUTH) });
    const name = within(dialog).getByLabelText<HTMLInputElement>(MEMBER_ACTIONS.nameLabel);
    expect(name.value).toBe(RUTH);
    expect(
      within(dialog).getByLabelText<HTMLInputElement>(MEMBER_ACTIONS.initialsLabel).value,
    ).toBe('RK');
    fireEvent.change(name, { target: { value: 'Ruth Keller-Ames' } });
    fireEvent.change(within(dialog).getByLabelText(MEMBER_ACTIONS.initialsLabel), {
      target: { value: 'RA' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveName }));
    await toastSays(MEMBER_ACTIONS.nameSaved);
    expect(data.members[1]).toMatchObject({ displayName: 'Ruth Keller-Ames', initials: 'RA' });
    expect(await screen.findByRole('button', { name: /^Ruth Keller-Ames/ })).toBeTruthy();
  });
});

describe('Roster member actions (A09, A10): no connection or a refusal', () => {
  it('says plainly when there is no connection, and keeps the dialog open', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'setMemberAccess').mockRejectedValue(new ClubApiRequestError('network', 0));
    await renderSignedIn(data, '#/roster', client);
    const dialog = await memberAction(RUTH, MEMBER_ACTIONS.changeRole);
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Admin/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveRole }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(NO_CONNECTION);
    expect(screen.getByRole('dialog', { name: MEMBER_ACTIONS.roleTitle(RUTH) })).toBeTruthy();
  });

  it('says why the club refused a change and loads the roster again when it was out of date', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'setMemberAccess').mockRejectedValue(new ClubApiRequestError('changed', 409));
    await renderSignedIn(data, '#/roster', client);
    const list = vi.spyOn(client, 'listMembers');
    const dialog = await memberAction(RUTH, MEMBER_ACTIONS.changeRole);
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Admin/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: MEMBER_ACTIONS.saveRole }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      memberActionProblem(new ClubApiRequestError('changed', 409)),
    );
    await waitFor(() => expect(list).toHaveBeenCalled());
  });
});

describe('Roster member actions (A09, A10): removed elsewhere, and members', () => {
  it('loads the roster again when the member was already removed elsewhere', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'removeMember').mockRejectedValue(new ClubApiRequestError('not_found', 404));
    vi.spyOn(client, 'updateMemberProfile').mockRejectedValue(
      new ClubApiRequestError('not_found', 404),
    );
    await renderSignedIn(data, '#/roster', client);
    const list = vi.spyOn(client, 'listMembers');
    const remove = await memberAction(RUTH, MEMBER_ACTIONS.remove, 'alertdialog');
    fireEvent.click(within(remove).getByRole('button', { name: MEMBER_ACTIONS.remove }));
    const gone = memberActionProblem(new ClubApiRequestError('not_found', 404));
    expect((await within(remove).findByRole('alert')).textContent).toBe(gone);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    fireEvent.click(within(remove).getByRole('button', { name: MEMBER_ACTIONS.keep }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    const name = await memberAction(RUTH, MEMBER_ACTIONS.editName);
    fireEvent.click(within(name).getByRole('button', { name: MEMBER_ACTIONS.saveName }));
    expect((await within(name).findByRole('alert')).textContent).toBe(gone);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('gives a member who is not an admin no actions menu', async () => {
    const data = sampleData();
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, '#/roster');
    await screen.findByRole('table', { name: 'Club members' });
    expect(screen.queryByRole('button', { name: MEMBER_ACTIONS.menu(RUTH) })).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(`^${RUTH}`) })).toBeNull();
  });
});
