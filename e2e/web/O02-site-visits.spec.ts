import { OPERATOR_COPY } from '../../web/src/pages/operatorCopy';
import { expect, jobTest, test } from '../fixtures';

// Signed in as the product owner (the demo's operator scenario, with a month of sample counts).
test.use({ scenario: 'operator' });

jobTest('O02', async (journey, page) => {
  await journey.openPage('operator');
  const visits = page.getByRole('region', { name: OPERATOR_COPY.visits });
  await journey.started(visits);
  // Each page's views, most first, with its days as a strip; and the sites that sent visitors.
  // A table beside the sidebar, its rows stacked as a list on a phone.
  const shown = visits
    .getByRole('table', { name: OPERATOR_COPY.pagesCaption })
    .or(visits.getByRole('list', { name: OPERATOR_COPY.pagesCaption }));
  await expect(shown.getByText('/', { exact: true })).toBeVisible();
  await expect(shown.getByRole('img').first()).toHaveAttribute('aria-label', /^Busiest day /);
  await expect(visits.getByText('www.google.com')).toBeVisible();
});
