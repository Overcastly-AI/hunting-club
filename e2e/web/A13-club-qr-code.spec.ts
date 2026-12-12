import { expect, jobTest } from '../fixtures';

// Club settings' Make a Club QR code opens the invite Dialog right there (never a trip to
// Members): Create invite link, and the code is on screen to scan, show full screen or share.
// On a phone Club settings is two taps (More, Club settings), so the phone walks the Members
// page's Active invites, Show QR code: the same code, within the start budget.
jobTest('A13', async (journey, page) => {
  if (journey.surface === 'W') {
    await journey.openPage('settings');
    await journey.click(page.getByRole('button', { name: 'Make a Club QR code' }));
    const dialog = page.getByRole('dialog', { name: 'Invite members' });
    await journey.started(dialog);
    await journey.click(dialog.getByRole('button', { name: 'Create invite link' }));
    await expect(dialog.getByRole('img', { name: 'Club invite QR code' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Show full screen' })).toBeVisible();
    await expect(page).toHaveURL(/#\/settings$/);
    return;
  }
  await journey.openPage('roster');
  const invites = page.getByRole('region', { name: 'Active invites' });
  await journey.click(invites.getByRole('button', { name: /^Show QR code, / }));
  const code = page.getByRole('dialog', { name: 'Oak Ridge Hunt Club' });
  await journey.started(code);
  await expect(code.getByText('Scan to join the club')).toBeVisible();
  await expect(code.getByRole('button', { name: 'Print for the clubhouse' })).toBeVisible();
});
