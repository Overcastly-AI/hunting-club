import { expect, jobTest } from '../fixtures';

jobTest('A16', async (journey, page) => {
  await journey.openPage('harvests');
  const exportCsv = page.getByRole('button', { name: 'Export CSV' });
  await journey.started(exportCsv);
  const download = page.waitForEvent('download');
  await journey.click(exportCsv);
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
});
