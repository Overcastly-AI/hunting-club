import { expect, jobTest } from '../fixtures';

jobTest('A05', async (journey, page) => {
  await journey.openPage('stands');
  await journey.click(page.getByRole('button', { name: 'Add stand' }));
  const name = page.getByRole('textbox', { name: 'Stand name' });
  await journey.started(page.getByRole('button', { name: 'Put at the cross' }));
  await journey.click(page.getByRole('button', { name: 'Put at the cross' }));
  await name.fill('Hedge Row Box');
  await journey.click(
    page.getByRole('group', { name: 'Placing a stand' }).getByRole('button', { name: 'Done' }),
  );
  const places = page.getByRole('region', { name: 'Stands and zones' });
  await expect(places.getByRole('button', { name: 'Hedge Row Box' })).toBeVisible();
});
