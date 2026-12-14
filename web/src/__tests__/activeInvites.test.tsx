// The invites still open, listed again on the roster (UX audit 2026-12-05, WP6): soonest to stop
// first, each Club QR code shown again without a new invite.
import { DAY_MS, type Invite } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { CLUB_QR_SHEET } from '../components/ClubQrSheet';
import { ACTIVE_INVITES } from '../pages/rosterCopy';
import { renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { clubQrSheet, createInviteLink } from '../testing/roster';
import { iso } from '../testing/clock';

/** An invite of the sample club, open for `days` from now (negative: expired). */
function invite(n: number, days: number, over: Partial<Invite> = {}): Invite {
  const now = Date.now();
  return {
    id: `7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d${String(n).padStart(2, '0')}`,
    clubId: sampleData().club!.id,
    token: String(n).padStart(2, '0').repeat(16),
    role: 'member',
    uses: 0,
    expiresAt: iso(now + days * DAY_MS),
    createdAt: iso(now),
    updatedAt: iso(now),
    ...over,
  };
}

/** The Active invites list's rows, as their text. */
const activeRows = async () =>
  within(await screen.findByRole('list', { name: ACTIVE_INVITES.title }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

describe('Invites on the web admin: active invites', () => {
  it('lists the invites someone could still join with, soonest to stop first', async () => {
    const data = sampleData();
    data.invites = [
      invite(1, 20, { uses: 3 }),
      invite(2, 5),
      invite(3, -1),
      invite(4, 9, { uses: 2, maxUses: 2 }),
      invite(5, 9, { role: 'guest', uses: 1, maxUses: 4 }),
    ];
    await renderSignedIn(data, '#/roster');
    const rows = await activeRows();
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^Member invite.*Works until .*Not used yet\./);
    expect(rows[1]).toMatch(/^Guest invite.*1 of 4 uses\./);
    expect(rows[2]).toMatch(/^Member invite.*Used 3 times\./);
  });

  it("shows an active invite's Club QR code again, full screen, making no new invite", async () => {
    const data = sampleData();
    data.invites = [invite(1, 5)];
    const client = fakeClubClient(data);
    const createInvite = vi.spyOn(client, 'createInvite');
    await renderSignedIn(data, '#/roster', client);
    await activeRows();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${ACTIVE_INVITES.show}`) }));
    const sheet = await clubQrSheet();
    expect(within(sheet).getByRole('img', { name: CLUB_QR_SHEET.imageLabel })).toBeTruthy();
    expect(createInvite).not.toHaveBeenCalled();
  });

  it('says there are none, and lists a new invite as soon as it is made', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    expect(await screen.findByText(ACTIVE_INVITES.none)).toBeTruthy();
    await createInviteLink();
    await screen.findByTestId('invite-link');
    expect(await activeRows()).toEqual([expect.stringMatching(/^Member invite.*Not used yet\./)]);
  });
});
