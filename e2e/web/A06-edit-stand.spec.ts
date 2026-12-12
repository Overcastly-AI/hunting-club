import { expect, jobTest } from '../fixtures';

// Stands and zones, then the stand's row: an admin's row opens the stand's editor on My club's
// map (UI Director: a row opens the edit, not just a selection). Then rename it and Done.
jobTest('A06', async (journey, page) => {
  await journey.openPage('stands');
  await journey.click(page.getByRole('button', { name: 'Edit Big Oak Ladder' }));
  const name = page.getByRole('textbox', { name: 'Stand name' });
  await journey.started(name);
  await name.fill('Big Oak Ladder North');
  await journey.click(
    page.getByRole('group', { name: 'Moving the stand' }).getByRole('button', { name: 'Done' }),
  );
  const places = page.getByRole('region', { name: 'Stands and zones' });
  await expect(places.getByRole('button', { name: 'Big Oak Ladder North' })).toBeVisible();
});
