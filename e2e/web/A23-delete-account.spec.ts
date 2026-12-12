import { ACCOUNT_DELETION, DELETE_ACCOUNT_WORD } from '@huntclub/shared';

import { jobTest } from '../fixtures';

// Destructive: the job's budget runs to the confirm step, which is not pressed.
jobTest('A23', async (journey, page) => {
  const account = await journey.openAccount();
  await journey.click(
    account.getByRole(journey.surface === 'W' ? 'menuitem' : 'button', {
      name: ACCOUNT_DELETION.action,
    }),
  );
  const dialog = page.getByRole('alertdialog', { name: ACCOUNT_DELETION.title });
  const word = dialog.getByRole('textbox', { name: ACCOUNT_DELETION.typeLabel });
  await journey.started(word);
  await word.fill(DELETE_ACCOUNT_WORD);
  await journey.wouldClick(dialog.getByRole('button', { name: ACCOUNT_DELETION.action }));
});
