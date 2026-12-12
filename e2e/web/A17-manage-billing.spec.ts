import { compPaidThrough, compPlanDays, DAY_MS, formatLongDate } from '@huntclub/shared';
import { jobById } from '@huntclub/shared/jobs';
import { COMP_PLAN } from '../../web/src/pages/billingCopy';
import { DEMO_COMP_DAYS } from '../../web/src/demo/demoServices';
import { expect, JOBS, Journey, jobTest, test } from '../fixtures';

/** Stripe's hosted pages: the test stops here, before Stripe, with a stand-in page. */
const STRIPE = /^https:\/\/[a-z.]*stripe\.com\//;

jobTest('A17', async (journey, page) => {
  await page.route(STRIPE, (route) => route.fulfill({ contentType: 'text/html', body: 'Stripe' }));
  await journey.openPage('billing');
  const manage = page.getByRole('button', { name: 'Manage subscription' });
  await journey.started(manage);
  await journey.click(manage);
  await expect(page).toHaveURL(STRIPE);
});

test.describe('on a pilot plan', () => {
  // A club an operator gave the club plan free (product order item 9): no Stripe, nothing to manage.
  test.use({ scenario: 'comp' });

  test('Billing says Complimentary until its last day', async ({ admin, surface }) => {
    await new Journey(admin, jobById(JOBS, 'A17'), surface).openPage('billing');
    const day = compPlanDays(Date.now() + DEMO_COMP_DAYS * DAY_MS).min;
    const plan = admin.getByRole('main');
    await expect(plan.getByText(COMP_PLAN.until, { exact: true })).toBeVisible();
    await expect(
      plan.getByText(formatLongDate(compPaidThrough(day)), { exact: true }),
    ).toBeVisible();
    await expect(plan.getByText(COMP_PLAN.price, { exact: true })).toBeVisible();
    await expect(admin.getByRole('button', { name: 'Manage subscription' })).toHaveCount(0);
  });
});
