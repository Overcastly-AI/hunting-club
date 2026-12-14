// The UI Director's member job A22 on the web admin: edit your own name and initials (account
// menu, More sheet), against the fake club service.
import {
  DISPLAY_NAME_PURPOSE,
  MEMBER_ACTIONS,
  NO_CONNECTION,
  ClubApiRequestError,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { YOUR_NAME } from '../pages/YourName';
import { renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { accountButton, openAccountMenu } from '../testing/shell';
import { MORE_LABEL } from '../shell/tabBar';
import { TAB_BAR_LABEL } from '../shell/shellNav';

import { DALE } from '../testing/roster';
import { toastSays } from '../testing/toasts';

/** The Your name dialog, as it opens. */
const nameDialog = () => screen.findByRole('dialog', { name: YOUR_NAME.title });

describe('Your name (A22)', () => {
  it('opens the first-run name form from the account menu, starting from your name', async () => {
    const data = sampleData();
    await renderSignedIn(data);
    fireEvent.click(
      within(await openAccountMenu()).getByRole('menuitem', { name: YOUR_NAME.title }),
    );
    const dialog = await nameDialog();
    expect(within(dialog).getByText(DISPLAY_NAME_PURPOSE)).toBeTruthy();
    const name = within(dialog).getByLabelText<HTMLInputElement>(YOUR_NAME.nameLabel);
    expect(name.value).toBe(DALE);
    fireEvent.change(name, { target: { value: 'Dale R Morgan' } });
    fireEvent.change(within(dialog).getByLabelText(YOUR_NAME.initialsLabel), {
      target: { value: 'DRM' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: YOUR_NAME.save }));
    await toastSays(MEMBER_ACTIONS.nameSaved);
    expect(data.members[0]).toMatchObject({ displayName: 'Dale R Morgan', initials: 'DRM' });
    await waitFor(() =>
      expect(within(screen.getByText('Dale R Morgan').closest('button')!).getByText('DRM')),
    );
    expect(within(await accountButton()).getByText('Dale R Morgan')).toBeTruthy();
  });

  it("is in the phone's More sheet too, and Cancel leaves the name as it was", async () => {
    const data = sampleData();
    await renderSignedIn(data);
    const tabs = screen.getByRole('navigation', { name: TAB_BAR_LABEL });
    fireEvent.click(within(tabs).getByRole('button', { name: MORE_LABEL }));
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    fireEvent.click(within(sheet).getByRole('button', { name: YOUR_NAME.title }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
    const dialog = await nameDialog();
    fireEvent.change(within(dialog).getByLabelText(YOUR_NAME.nameLabel), {
      target: { value: 'Somebody Else' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: YOUR_NAME.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: YOUR_NAME.title })).toBeNull());
    expect(data.members[0]!.displayName).toBe(DALE);
  });
});

describe('Your name (A22), offline', () => {
  it('says plainly when there is no connection', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'updateMemberProfile').mockRejectedValue(
      new ClubApiRequestError('network', 0),
    );
    await renderSignedIn(data, '', client);
    fireEvent.click(
      within(await openAccountMenu()).getByRole('menuitem', { name: YOUR_NAME.title }),
    );
    const dialog = await nameDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: YOUR_NAME.save }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(NO_CONNECTION);
  });
});
