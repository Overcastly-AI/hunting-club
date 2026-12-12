import { expect, jobTest } from '../fixtures';

// The Roster's active invite: its Club QR code, to scan or print.
jobTest('A13', async (journey, page) => {
  await journey.openPage('roster');
  const invites = page.getByRole('region', { name: 'Active invites' });
  await journey.click(invites.getByRole('button', { name: /^Show QR code, / }));
  const code = page.getByRole('dialog', { name: 'Oak Ridge Hunt Club' });
  await journey.started(code);
  await expect(code.getByText('Scan to join the club')).toBeVisible();
  await expect(code.getByRole('button', { name: 'Print for the clubhouse' })).toBeVisible();
});
