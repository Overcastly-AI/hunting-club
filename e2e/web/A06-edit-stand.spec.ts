import { expect, jobTest } from '../fixtures';

// My club's Stands and zones list, then the stand's row: its details, then Edit stand.
jobTest('A06', async (journey, page) => {
  const places = page.getByRole('region', { name: 'Stands and zones' });
  await journey.click(places.getByRole('button', { name: 'Big Oak Ladder' }));
  await journey.click(
    page
      .getByRole('dialog', { name: 'Big Oak Ladder' })
      .getByRole('button', { name: 'Edit stand' }),
  );
  const name = page.getByRole('textbox', { name: 'Stand name' });
  await journey.started(name);
  await name.fill('Big Oak Ladder North');
  await journey.click(
    page.getByRole('group', { name: 'Moving the stand' }).getByRole('button', { name: 'Done' }),
  );
  await expect(places.getByRole('button', { name: 'Big Oak Ladder North' })).toBeVisible();
});
