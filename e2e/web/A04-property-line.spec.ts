import { expect, jobTest } from '../fixtures';

// The start of the job: the property line's editor open on My club, its corners ready to move.
jobTest('A04', async (journey, page) => {
  const places = page.getByRole('region', { name: 'Stands and zones' });
  await journey.click(places.getByRole('button', { name: /^Edit Oak Ridge Hunt Club\b/ }));
  const corners = page.getByRole('group', { name: 'Property line corners' });
  await journey.started(corners);
  await expect(corners.getByRole('button', { name: /^Corner 1 of / })).toBeVisible();
});
