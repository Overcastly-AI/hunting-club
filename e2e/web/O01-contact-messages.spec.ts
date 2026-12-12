import { OPERATOR_COPY } from '../../web/src/pages/operatorCopy';
import { expect, jobTest, test } from '../fixtures';

// Signed in as the product owner (the demo's operator scenario): the Operator area shows.
test.use({ scenario: 'operator' });

jobTest('O01', async (journey, page) => {
  await journey.openPage('operator');
  const messages = page.getByRole('list', { name: OPERATOR_COPY.messages });
  await journey.started(messages);
  // Newest first, each with the address to reply to.
  const first = messages.getByRole('listitem').first();
  await expect(first.getByRole('heading', { level: 3 })).toHaveText('Wade Pruitt');
  await expect(first.getByRole('link', { name: 'wade.pruitt@example.com' })).toHaveAttribute(
    'href',
    'mailto:wade.pruitt@example.com',
  );
});
