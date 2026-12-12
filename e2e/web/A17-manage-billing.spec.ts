import { expect, jobTest } from '../fixtures';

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
