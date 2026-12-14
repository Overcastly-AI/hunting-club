// The account menu: its row while the club loads, who is signed in, Sign out, Theme, Privacy and
// Terms, and the same Theme choice in the phone's More sheet.
import {
  THEME_ATTRIBUTE,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
} from '@huntclub/design';
import { emailStandInName, LEGAL_DOCS, LEGAL_PATHS } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ACCOUNT_LABEL, accountIdentity } from '../shell/Account';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData, SIGNED_IN } from '../testing/fakeClubApi';
import { accountButton, openAccountMenu, tabs } from '../testing/shell';

describe('the account menu: its row', () => {
  it('holds the account row in its shape while the club loads, then fills it', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const getClub = client.getClub.bind(client);
    const waiting: (() => void)[] = [];
    vi.spyOn(client, 'getClub').mockImplementation(
      (id) => new Promise((resolve) => waiting.push(() => resolve(getClub(id)))),
    );
    const shown = renderSignedIn(data, '', client);
    await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
    // The account row in its own shape, no guess at a role or name (the club's row holds its
    // shape too, until the account's list of clubs names it).
    expect(document.querySelector('[data-shape="identity"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(`^${ACCOUNT_LABEL}`) })).toBeNull();
    vi.mocked(client.getClub).mockImplementation(getClub);
    waiting.forEach((answer) => answer());
    await shown;
    await accountButton();
    expect(document.querySelector('[data-shape="identity"]')).toBeNull();
  });

  it("shows the member's saved name and initials, with the email in the menu", async () => {
    const data = sampleData();
    const me = data.members.find((m) => m.userId === SIGNED_IN.userId)!;
    me.initials = 'DX'; // saved initials win over ones from the name
    await renderSignedIn(data);
    const button = await accountButton();
    await waitFor(() => expect(within(button).getByText(me.displayName)).toBeTruthy());
    expect(button.querySelector('[data-slot="avatar-fallback"]')?.textContent).toBe('DX');
    const menu = await openAccountMenu();
    expect(within(menu).getByText(me.displayName)).toBeTruthy();
    expect(within(menu).getByText(SIGNED_IN.email)).toBeTruthy();
  });

  it('with no club, writes only the email, with initials from its shared stand-in', () => {
    const user = (email?: string) => ({ userId: SIGNED_IN.userId, ...(email ? { email } : {}) });
    expect(accountIdentity({ user: user('jane_doe@example.com'), me: null })).toEqual({
      name: undefined,
      avatar: { name: emailStandInName('jane_doe@example.com') },
    });
    expect(accountIdentity({ user: user(), me: null }).avatar.name).toBe('');
    expect(accountIdentity({ user: undefined, me: null }).avatar.name).toBe('');
  });
});

describe('the account menu: what it holds', () => {
  it('is the only place with Sign out, and holds who is signed in, Theme, Privacy and Terms', async () => {
    await renderSignedIn();
    expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    const button = await accountButton();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const menu = await openAccountMenu();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(within(menu).getByText(SIGNED_IN.email)).toBeTruthy();
    expect(within(menu).getByRole('group', { name: THEME_LABEL })).toBeTruthy();
    for (const [id, doc] of Object.entries(LEGAL_DOCS)) {
      expect(within(menu).getByRole('menuitem', { name: doc.title }).getAttribute('href')).toBe(
        LEGAL_PATHS[id as keyof typeof LEGAL_PATHS],
      );
    }
    expect(screen.getAllByRole('menuitem', { name: 'Sign out' })).toHaveLength(1);
    // Esc closes it and puts focus back on the button.
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(button.getAttribute('aria-expanded')).toBe('false'));
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
  });
});

describe('the account menu: Theme', () => {
  it('switches the theme at once and keeps the choice in this browser', async () => {
    await renderSignedIn();
    const pick = async (name: string) =>
      fireEvent.click(within(await openAccountMenu()).getByRole('menuitemradio', { name }));
    await pick('Light');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    await pick('Dark');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    // System: the device decides, so the attribute goes.
    await pick('System');
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    localStorage.removeItem(THEME_STORAGE_KEY);
  });

  it('offers the same Theme choice, with the same words, in the sidebar menu and the phone More sheet', async () => {
    await renderSignedIn();
    const expected = THEME_PREFERENCES.map((p) => THEME_PREFERENCE_LABELS[p]);
    const menu = await openAccountMenu();
    const inMenu = within(within(menu).getByRole('group', { name: THEME_LABEL }))
      .getAllByRole('menuitemradio')
      .map((r) => r.textContent);
    expect(inMenu).toEqual(expected);
    fireEvent.keyDown(menu, { key: 'Escape' });
    fireEvent.click(within(tabs()).getByRole('button', { name: MORE_LABEL }));
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    const inSheet = within(within(sheet).getByRole('radiogroup', { name: THEME_LABEL }))
      .getAllByRole('radio')
      .map((r) => r.closest('div')!.textContent);
    expect(inSheet).toEqual(expected);
  });
});
