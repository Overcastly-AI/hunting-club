// Delete account (App Store 5.1.1(v)) from the account menu: the confirm step, the club service's
// refusal while a club still needs this admin (with where to sort it out), and signing out once done.
import {
  ACCOUNT_DELETION,
  ADMIN_PAGES,
  ClubApiRequestError,
  NO_CONNECTION,
  signInCopy,
  soleAdminLine,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { openAccountMenu } from '../testing/shell';

async function openDeleteAccount() {
  const menu = await openAccountMenu();
  fireEvent.click(within(menu).getByRole('menuitem', { name: ACCOUNT_DELETION.action }));
  return within(await screen.findByRole('alertdialog', { name: ACCOUNT_DELETION.title }));
}

/** Types the word and presses Delete account. */
function confirm(dialog: ReturnType<typeof within>, typed = 'delete') {
  fireEvent.change(dialog.getByLabelText(ACCOUNT_DELETION.typeLabel), { target: { value: typed } });
  fireEvent.click(dialog.getByRole('button', { name: ACCOUNT_DELETION.action }));
}

/** The admin alone in a club with no plan: nothing keeps the account. */
function aloneNoPlan() {
  const data = sampleData();
  data.members = data.members.filter((m) => m.role === 'admin');
  data.subscription = null;
  return data;
}

beforeEach(() => localStorage.clear());

it('says what goes and what keeps working, and waits for the word', async () => {
  await renderSignedIn(aloneNoPlan());
  const dialog = await openDeleteAccount();
  for (const effect of ACCOUNT_DELETION.effects) expect(dialog.getByText(effect)).toBeTruthy();
  expect(dialog.getByText(ACCOUNT_DELETION.byEmail)).toBeTruthy();
  const button = dialog.getByRole('button', { name: ACCOUNT_DELETION.action });
  expect(button).toHaveProperty('disabled', true);
  fireEvent.change(dialog.getByLabelText(ACCOUNT_DELETION.typeLabel), { target: { value: 'DEL' } });
  expect(button).toHaveProperty('disabled', true);
  fireEvent.change(dialog.getByLabelText(ACCOUNT_DELETION.typeLabel), {
    target: { value: 'delete' },
  });
  expect(button).toHaveProperty('disabled', false);
});

it('deletes the account, signs out (revoking what it can) and says it is done', async () => {
  const data = aloneNoPlan();
  const { auth } = await renderSignedIn(data);
  const revoke = vi.spyOn(auth, 'revoke');
  confirm(await openDeleteAccount());
  await screen.findByRole('heading', { level: 1, name: signInCopy.title });
  expect(screen.getByText(ACCOUNT_DELETION.done)).toBeTruthy();
  expect(revoke).toHaveBeenCalled();
  expect(data.club).toBeNull();
});

it('while the club needs this admin: names it, links Billing and Members, deletes nothing', async () => {
  const data = sampleData(); // an active plan and other members
  await renderSignedIn(data);
  confirm(await openDeleteAccount());
  const refused = within(
    await screen.findByRole('alertdialog', { name: ACCOUNT_DELETION.refusedTitle }),
  );
  const line = soleAdminLine(
    { id: data.club!.id, name: data.club!.name, livePlan: true },
    {
      billing: ADMIN_PAGES.billing,
      members: ADMIN_PAGES.roster,
    },
  );
  expect(refused.getByText(line)).toBeTruthy();
  expect(refused.getByRole('link', { name: ADMIN_PAGES.billing }).getAttribute('href')).toBe(
    '#/billing',
  );
  expect(refused.getByRole('link', { name: ADMIN_PAGES.roster }).getAttribute('href')).toBe(
    '#/roster',
  );
  expect(data.club).not.toBeNull();
  expect(data.members).toHaveLength(3);
  // Following a link closes the dialog and leaves the admin signed in.
  fireEvent.click(refused.getByRole('link', { name: ADMIN_PAGES.roster }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

it('with no connection, says so and keeps the dialog open to try again', async () => {
  const data = aloneNoPlan();
  const client = fakeClubClient(data);
  client.deleteMyAccount = async () => {
    throw new ClubApiRequestError('network', 0);
  };
  await renderSignedIn(data, '', client);
  const dialog = await openDeleteAccount();
  confirm(dialog);
  expect((await dialog.findByRole('alert')).textContent).toBe(NO_CONNECTION);
  expect(screen.getByRole('alertdialog', { name: ACCOUNT_DELETION.title })).toBeTruthy();
  expect(data.club).not.toBeNull();
});
