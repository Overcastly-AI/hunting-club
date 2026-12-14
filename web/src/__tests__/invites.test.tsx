// Inviting members from the web admin (UX audit 2026-12-05, WP6): only admins are offered it,
// a new club's home asks for its first hunters, the Club QR code goes full screen and prints
// for the clubhouse, and the invites still open are listed again.
import { CLUB_MAP_PACK_ON_PHONES, CLUB_QR_SCAN_PATH, DAY_MS } from '@huntclub/shared';
import { screen, within } from '@testing-library/react';
import { ACTIVE_INVITES, NO_OTHER_MEMBERS, ONLY_ADMINS_INVITE } from '../pages/rosterCopy';
import {
  INVITE_PLAN_NEEDED,
  INVITE_TITLE,
  MEMBER_SIGNS_IN,
  REMOVED_NEED_NEW_INVITE,
} from '../components/inviteCopy';
import { renderSignedIn } from '../testing/app';
import { asMember, fakeClubClient, sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { openBuildDialog } from '../testing/mapPacks';
import { needsYou } from '../testing/needsYou';
import { createInviteLink } from '../testing/roster';
import { iso } from '../testing/clock';

/** The sample club with the signed-in person (Dale) a member, and Ruth its admin. */
function memberWithAdmin(): MemoryClubData {
  const data = asMember(sampleData());
  data.members[1] = { ...data.members[1]!, role: 'admin' };
  return data;
}

describe('Invites on the web admin: who is offered it', () => {
  it('never offers a member Invite members, says only admins can, and asks the API for no invite or key', async () => {
    const data = memberWithAdmin();
    const client = fakeClubClient(data);
    const listInvites = vi.spyOn(client, 'listInvites');
    const getClubSecret = vi.spyOn(client, 'getClubSecret');
    await renderSignedIn(data, '#/roster', client);
    expect(await screen.findByText(ONLY_ADMINS_INVITE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: INVITE_TITLE })).toBeNull();
    expect(screen.queryByRole('heading', { name: ACTIVE_INVITES.title })).toBeNull();
    expect(listInvites).not.toHaveBeenCalled();
    expect(getClubSecret).not.toHaveBeenCalled();
  });

  it('offers an admin Invite members, with no only-admins line', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    expect(await screen.findByRole('button', { name: INVITE_TITLE })).toBeTruthy();
    expect(screen.queryByText(ONLY_ADMINS_INVITE)).toBeNull();
  });
});

describe('Invites on the web admin: a club with nobody else', () => {
  it('asks the admin of a club with nobody else to invite their first hunters, linking to the roster', async () => {
    const data = sampleData();
    data.members = [data.members[0]!];
    await renderSignedIn(data);
    expect(await needsYou()).toContainEqual({
      text: `Invite your first hunters${`Make the Club QR code. Members scan it in the app: ${CLUB_QR_SCAN_PATH}.`}`,
      to: '#/roster',
    });
  });

  it('drops the first-hunters to-do once the club has members', async () => {
    await renderSignedIn(sampleData());
    const rows = await needsYou();
    expect(rows.some((row) => row.text?.startsWith('Invite your first hunters'))).toBe(false);
  });

  it('tells an admin alone on the roster where members scan the Club QR code', async () => {
    const data = sampleData();
    data.members = [data.members[0]!];
    await renderSignedIn(data, '#/roster');
    expect(await screen.findByText(NO_OTHER_MEMBERS.line)).toBeTruthy();
    expect(NO_OTHER_MEMBERS.line).toContain(CLUB_QR_SCAN_PATH);
  });
});

describe('Invites on the web admin: a club with no open plan (owner bug 2026-12-05: a second phone could not join)', () => {
  it.each([
    ['never had one', null],
    ['lapsed', 'canceled'],
  ] as const)(
    'says members join with a club plan and links to Billing, making no invite (%s)',
    async (_case, status) => {
      const data = sampleData();
      data.subscription = status
        ? { ...data.subscription!, status, paidThrough: iso(Date.now() - 60 * DAY_MS) }
        : null;
      await renderSignedIn(data, '#/roster');
      const dialog = await createInviteLink();
      expect(await within(dialog).findByText(INVITE_PLAN_NEEDED)).toBeTruthy();
      expect(within(dialog).getByRole('link', { name: 'Go to Billing' }).getAttribute('href')).toBe(
        '#/billing',
      );
      expect(within(dialog).queryByTestId('invite-link')).toBeNull();
      expect(data.invites).toHaveLength(0);
    },
  );
});

describe('Invites on the web admin: what admins are told', () => {
  it('tells the admin that new members sign in once to finish joining', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    expect(dialog.textContent).toContain(MEMBER_SIGNS_IN);
    expect(NO_OTHER_MEMBERS.steps).toContain(MEMBER_SIGNS_IN);
  });

  it('tells the admin that someone taken off the roster needs an invite made since', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    expect((await createInviteLink()).textContent).toContain(REMOVED_NEED_NEW_INVITE);
  });

  it("tells the admin building a map pack how members' phones get it, in the app's words", async () => {
    await renderSignedIn(sampleData(), '#/maps');
    const dialog = await openBuildDialog();
    expect(dialog.textContent).toContain(CLUB_MAP_PACK_ON_PHONES);
  });
});
