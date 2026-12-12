import { compPaidThrough, compPlanDays, formatLongDate } from '@huntclub/shared';
import { sampleData } from '@huntclub/shared/memoryClub';
import { PILOT_COPY } from '../../web/src/pages/operatorCopy';
import { expect, jobTest, test } from '../fixtures';

// Signed in as the product owner, their club on no plan yet (the demo's pilot scenario).
test.use({ scenario: 'pilot' });

jobTest('O03', async (journey, page) => {
  await journey.openPage('operator');
  const pilots = page.getByRole('region', { name: PILOT_COPY.title });
  const clubId = pilots.getByLabel(PILOT_COPY.clubId);
  await journey.started(clubId);
  const club = sampleData().club!;
  const { max } = compPlanDays(Date.now());
  // Typing and choosing a day are input, not clicks.
  await clubId.fill(club.id);
  await pilots.getByLabel(PILOT_COPY.until).fill(max);
  await journey.click(pilots.getByRole('button', { name: PILOT_COPY.give }));
  const day = formatLongDate(compPaidThrough(max));
  await expect(page.getByText(PILOT_COPY.given(club.name, day)).first()).toBeVisible();
  const list = pilots.getByRole('list', { name: PILOT_COPY.listLabel });
  await expect(list.getByRole('heading', { level: 3, name: club.name })).toBeVisible();
});
