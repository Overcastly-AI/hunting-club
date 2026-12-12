import { ZONE_ONLY_WAITING_TITLE } from '@huntclub/shared';
import { expect, jobTest } from '../fixtures';

// The seeded club's phones have not said which app they run, so Zone only waits on their app
// updates: the admin's choice ends at that notice, naming who to ask (the club API holds the
// same rule).
jobTest('A14', async (journey, page) => {
  await journey.openPage('settings');
  const sharing = page.getByRole('region', { name: 'Location sharing' });
  const zoneOnly = sharing.getByRole('radio', { name: /^Zone only\b/ });
  await journey.started(zoneOnly);
  await zoneOnly.click();
  await expect(sharing.getByText(ZONE_ONLY_WAITING_TITLE)).toBeVisible();
});
