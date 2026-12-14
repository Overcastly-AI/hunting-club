// My club → Your name: a member whose name is only their email's stand-in is asked for the
// name they go by, saved through the club API's member profile update.
// The UI Director's member job A22: edit your own name and initials from the account menu and
// the More sheet.
import {
  ClubApiRequestError,
  DISPLAY_NAME_PROBLEMS,
  DISPLAY_NAME_PURPOSE,
  MEMBER_ACTIONS,
  NO_CONNECTION,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { YOUR_NAME } from '../pages/YourName';
import { MORE_LABEL } from '../shell/tabBar';
import { TAB_BAR_LABEL } from '../shell/shellNav';
import { renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData, SIGNED_IN } from '../testing/fakeClubApi';
import { DALE } from '../testing/roster';
import { accountButton, openAccountMenu } from '../testing/shell';
import { toastSays } from '../testing/toasts';

/** Sample data whose signed-in admin (dale@example.com) is still named "dale". */
function standInData() {
  const data = sampleData();
  data.members[0] = { ...data.members[0]!, displayName: 'dale', initials: 'D' };
  return data;
}

const prompt = async () =>
  (await screen.findByRole('heading', { level: 2, name: YOUR_NAME.title })).closest('section')!;

beforeEach(() => localStorage.clear());

describe('Your name', () => {
  it('asks a stand-in for their name, says what it is for, and saves it', async () => {
    const data = standInData();
    await renderSignedIn(data);
    const section = within(await prompt());
    expect(section.getByText(new RegExp(DISPLAY_NAME_PURPOSE))).toBeTruthy();
    expect(section.getByText(/Members see you as “dale”/)).toBeTruthy();

    fireEvent.change(section.getByLabelText(YOUR_NAME.nameLabel), {
      target: { value: '  Dale   Morgan ' },
    });
    expect(section.getByLabelText<HTMLInputElement>(YOUR_NAME.initialsLabel).value).toBe('DM');
    fireEvent.click(section.getByRole('button', { name: YOUR_NAME.save }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: YOUR_NAME.title })).toBeNull(),
    );
    const me = data.members.find((m) => m.userId === SIGNED_IN.userId)!;
    expect(me).toMatchObject({ displayName: 'Dale Morgan', initials: 'DM' });
    // The account menu follows the saved name.
    const account = await accountButton();
    await waitFor(() => expect(within(account).getByText('Dale Morgan')).toBeTruthy());
  });

  it('holds the name to the shared rules before calling the API', async () => {
    const data = standInData();
    await renderSignedIn(data);
    const section = within(await prompt());
    fireEvent.change(section.getByLabelText(YOUR_NAME.nameLabel), {
      target: { value: 'dale_morgan' },
    });
    expect(section.getByText(DISPLAY_NAME_PROBLEMS.characters)).toBeTruthy();
    fireEvent.click(section.getByRole('button', { name: YOUR_NAME.save }));
    expect(data.members[0]!.displayName).toBe('dale');
  });
});

describe('Your name, once asked', () => {
  it('can keep the stand-in, and stays out of the way on this browser after', async () => {
    const data = standInData();
    const view = await renderSignedIn(data);
    const section = within(await prompt());
    fireEvent.click(section.getByRole('button', { name: YOUR_NAME.keep('dale') }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: YOUR_NAME.title })).toBeNull(),
    );
    expect(data.members[0]!.displayName).toBe('dale');

    view.unmount();
    await renderSignedIn(data);
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    expect(screen.queryByRole('heading', { level: 2, name: YOUR_NAME.title })).toBeNull();
  });

  it('never asks someone who has a name', async () => {
    await renderSignedIn(sampleData());
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    expect(screen.queryByRole('heading', { level: 2, name: YOUR_NAME.title })).toBeNull();
  });
});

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
