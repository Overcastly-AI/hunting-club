import { jobById } from '@huntclub/shared/jobs';
import { expect, JOBS, Journey, test } from '../fixtures';
import type { Locator, Page } from '@playwright/test';

// UAT 2026-12-11: on a 390 x 844 phone, Done on a shape the club rules refuse said why below the
// bottom sheet (y 959, the sheet ending at 787). The refusal now heads the editor, inside the
// visible sheet. Phones only (the P project); the desktop panel has no sheet edge.
test.use({ viewport: { width: 390, height: 844 } });
test.skip(({ surface }) => surface !== 'P', 'the bottom sheet is a phone layout');

/** The refusal is on screen: inside the viewport and inside the sheet that holds it. */
async function inVisibleSheet(page: Page, alert: Locator) {
  await expect(alert).toBeInViewport({ ratio: 1 });
  const box = (await alert.boundingBox())!;
  const sheet = (await alert.locator('xpath=ancestor::section[1]').boundingBox())!;
  const { height } = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(sheet.y);
  expect(box.y + box.height).toBeLessThanOrEqual(Math.min(sheet.y + sheet.height, height));
}

test('A07 a refused zone says why inside the sheet', async ({ admin, surface }) => {
  const journey = new Journey(admin, jobById(JOBS, 'A07'), surface);
  await journey.openPage('stands');
  await journey.click(admin.getByRole('button', { name: 'Draw zone' }));
  const map = admin.getByRole('application', { name: /^Map of / });
  const box = (await map.boundingBox())!;
  for (const corner of [
    { x: 0.76, y: 0.3 },
    { x: 0.86, y: 0.3 },
    { x: 0.81, y: 0.36 },
  ])
    await journey.clickAt(map, { x: box.width * corner.x, y: box.height * corner.y });
  // No name: the shared zone rules refuse it.
  await admin
    .getByRole('group', { name: 'Drawing zone' })
    .getByRole('button', { name: 'Done' })
    .click();
  await inVisibleSheet(admin, admin.getByRole('alert').filter({ hasText: /\S/ }).first());
});

test('A04 a refused property line says why inside the sheet', async ({ admin }) => {
  const places = admin.getByRole('region', { name: 'Stands and zones' });
  await places.getByRole('button', { name: /^Edit Oak Ridge Hunt Club\b/ }).click();
  await admin.getByRole('textbox', { name: /name/i }).first().fill('');
  await admin.getByRole('button', { name: 'Done' }).click();
  await inVisibleSheet(admin, admin.getByRole('alert').filter({ hasText: /\S/ }).first());
});
