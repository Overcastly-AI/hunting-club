// The UI Director's member job A11 on the web admin: revoke an unused invite (Active invites),
// asked first, against the fake club service.
import { DAY_MS, type Invite } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ACTIVE_INVITES } from '../pages/rosterCopy';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';

import { toastSays } from '../testing/toasts';

describe('Revoke an unused invite (A11)', () => {
  const invite = (data: MemoryClubData): Invite => {
    const now = Date.now();
    return {
      id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d01',
      clubId: data.club!.id,
      token: '01'.repeat(16),
      role: 'member',
      uses: 0,
      expiresAt: new Date(now + 7 * DAY_MS).toISOString(),
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    };
  };

  it('asks first, then revokes it: gone from the list and the club, with a toast', async () => {
    const data = sampleData();
    data.invites = [invite(data)];
    await renderSignedIn(data, '#/roster');
    const revoke = await screen.findByRole('button', {
      name: new RegExp(`^${ACTIVE_INVITES.revoke}, member invite until`),
    });
    expect(revoke.className).toMatch(/\bh-control\b/);
    expect(revoke.className).toMatch(/\bborder-destructive\b/);
    fireEvent.click(revoke);
    const dialog = await screen.findByRole('alertdialog', { name: ACTIVE_INVITES.revokeTitle });
    expect(ACTIVE_INVITES.revokeTitle).toBe(
      "Revoke this invite? Anyone holding the QR code can't join with it.",
    );
    fireEvent.click(within(dialog).getByRole('button', { name: ACTIVE_INVITES.revoke }));
    await toastSays(ACTIVE_INVITES.revoked);
    expect(await screen.findByText(ACTIVE_INVITES.none)).toBeTruthy();
    expect(data.invites).toEqual([]);
  });

  it('keeps the invite when the admin keeps it', async () => {
    const data = sampleData();
    data.invites = [invite(data)];
    await renderSignedIn(data, '#/roster');
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`^${ACTIVE_INVITES.revoke}, `) }),
    );
    const dialog = await screen.findByRole('alertdialog', { name: ACTIVE_INVITES.revokeTitle });
    fireEvent.click(within(dialog).getByRole('button', { name: ACTIVE_INVITES.keep }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.invites).toHaveLength(1);
  });
});
