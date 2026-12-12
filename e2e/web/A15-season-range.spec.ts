import { jobById } from '@huntclub/shared/jobs';
import { expect, JOBS, Journey, test } from '../fixtures';

// UAT 2026-12-11: a refused custom season was said under the open date popover, covered by it.
// It is said inside the popover now, in full view, on a 390 x 844 phone and on the desktop.
test('A15 a refused custom season is said in view, never under the dates', async ({
  admin,
  surface,
}) => {
  if (surface === 'P') await admin.setViewportSize({ width: 390, height: 844 });
  await new Journey(admin, jobById(JOBS, 'A15'), surface).openPage('harvests');
  await admin.getByLabel('Season', { exact: true }).selectOption('custom');
  const dates = admin.getByRole('dialog', { name: 'Season dates' });
  await dates.getByLabel('Season starts').fill('2025-01-01');
  await dates.getByLabel('Season ends').fill('2026-06-01');
  const alert = dates.getByRole('alert');
  await expect(alert).toContainText('Pick a season of up to a year');
  await expect(alert).toBeInViewport({ ratio: 1 });
  // Said once: nothing on the page under the popover.
  await expect(admin.getByRole('alert').filter({ hasText: /season/i })).toHaveCount(1);
});
