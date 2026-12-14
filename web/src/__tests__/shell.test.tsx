import {
  THEME_ATTRIBUTE,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
} from '@huntclub/design';
import {
  ADMIN_PATH,
  CLUB_SWITCHER,
  ClubApiRequestError,
  CREATE_CLUB,
  emailStandInName,
  LEGAL_DOCS,
  LEGAL_PATHS,
  signInCopy,
} from '@huntclub/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SESSION_EXPIRED } from '../App';
import { BILLING_ALERT_LABELS } from '../billingStatus';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { invalidateQueries, QUERIES } from '../components/queryCache';
import { STATUSES } from '../components/StatusBadge';
import { ACCOUNT_LABEL, accountIdentity } from '../shell/Account';
import { CLUB_LABEL } from '../shell/ClubSwitcher';
import { SHELL_VIEW_HEIGHT } from '../shell/layout';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { isOperatorPage, PAGES, pageHref } from '../shell/routes';
import { slot } from '../map/slots';
import { go, renderSignedIn, settled } from '../testing/app';
import { fakeClubClient, sampleData, SIGNED_IN } from '../testing/fakeClubApi';
import {
  accountButton,
  openAccountMenu,
  pressMenuTrigger,
  signOutFromMenu,
} from '../testing/shell';

const nav = () => screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
const tabs = () => screen.getByRole('navigation', { name: TAB_BAR_LABEL });

describe('navigation', () => {
  it('lists every page in the sidebar in order, in its Club and Club plan groups, and marks the current one', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    const links = within(nav()).getAllByRole('link');
    // The Operator area is for operators only (operator.test.tsx).
    const club = PAGES.filter((p) => !isOperatorPage(p));
    expect(links.map((a) => a.textContent)).toEqual(club.map((p) => p.label));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(club.map((p) => pageHref(p.path)));
    expect(links.filter((a) => a.getAttribute('aria-current') === 'page')).toEqual([
      within(nav()).getByRole('link', { name: 'Harvests' }),
    ]);
    // The current item is on --accent, never orange.
    const current = within(nav()).getByRole('link', { name: 'Harvests' });
    expect(current.getAttribute('data-active')).toBe('true');
    expect(current.className).not.toMatch(/primary/);
    expect(within(nav()).getByText('Club')).toBeTruthy();
    expect(within(nav()).getByText('Club plan')).toBeTruthy();
    expect(within(nav()).queryByText('Account')).toBeNull();
  });

  it('gives the phone a tab bar of the main pages and a More tab', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    const links = within(tabs()).getAllByRole('link');
    const main = PAGES.filter((p) => !('inMore' in p));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(main.map((p) => pageHref(p.path)));
    expect(links.map((a) => a.textContent)).toEqual(['My club', 'Members', 'Stands', 'Harvests']);
    expect(
      within(tabs()).getByRole('link', { name: 'Harvests' }).getAttribute('aria-current'),
    ).toBe('page');
    // The phone's fifth tab: it opens a sheet with the pages that do not fit and the account.
    expect(within(tabs()).getByRole('button', { name: MORE_LABEL })).toBeTruthy();
  });

  it('opens the More sheet with Map packs, Billing, the club and the account, and names a page inside it', async () => {
    await renderSignedIn(sampleData(), '#/maps');
    const more = within(tabs()).getByRole('button', {
      name: new RegExp(`^${MORE_LABEL} ?, current page: Map packs$`),
    });
    fireEvent.click(more);
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    const pages = within(
      within(sheet).getByRole('navigation', { name: 'More pages' }),
    ).getAllByRole('link');
    expect(pages.map((a) => a.textContent)).toEqual(['Map packs', 'Billing']);
    expect(
      within(sheet).getByRole('link', { name: new RegExp(`^Club: ${sampleData().club!.name}`) }),
    ).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('link', { name: 'Billing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
  });

  it('closes the More sheet when the page changes another way (Back, a link on the page)', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    fireEvent.click(within(tabs()).getByRole('button', { name: MORE_LABEL }));
    await screen.findByRole('dialog', { name: MORE_LABEL });
    go('#/club');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
    expect(
      within(tabs()).getByRole('button', { name: MORE_LABEL }).getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('puts a status Badge on Billing (a dot on More) with its reason when payment is past due', async () => {
    const data = sampleData();
    await renderSignedIn({ ...data, subscription: { ...data.subscription!, status: 'past_due' } });
    const reason = BILLING_ALERT_LABELS.pastDue;
    const billing = await within(nav()).findByRole('link', {
      name: new RegExp(`^Billing ?, ${reason}$`),
    });
    // The Badge's word beside it (never colour alone), hidden from screen readers, who hear the reason.
    const badge = billing.closest('li')!.querySelector('[data-slot="badge"]')!;
    expect(badge.textContent).toBe(STATUSES.pastDue.label);
    expect(badge.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(
      within(tabs()).getByRole('button', { name: new RegExp(`^${MORE_LABEL} ?, ${reason}$`) }),
    ).toBeTruthy();
  });

  it('keeps the Billing warning when a reload of the subscription fails', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn({
      ...data,
      subscription: { ...data.subscription!, status: 'past_due' },
    });
    const pastDue = new RegExp(`^Billing ?, ${BILLING_ALERT_LABELS.pastDue}$`);
    await within(nav()).findByRole('link', { name: pastDue });
    const failed = vi.fn(async () => Promise.reject(new ClubApiRequestError('internal', 500)));
    client.getSubscription = failed;
    act(() => invalidateQueries([QUERIES.shell]));
    await waitFor(() => expect(failed).toHaveBeenCalled());
    await settled();
    expect(within(nav()).getByRole('link', { name: pastDue })).toBeTruthy();
  });

  it('puts the topbar (sidebar toggle and breadcrumb) over every page, My club included', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const crumbs = () => screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs()).getByRole('link', { name: sampleData().club!.name })).toBeTruthy();
    expect(within(crumbs()).getByText('Members').getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Toggle sidebar' })).toBeTruthy();
    go('#/club');
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    // The same topbar over the map: the toggle, and My club alone (no link back to itself).
    expect(document.querySelectorAll('[data-slot="shell-topbar"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Toggle sidebar' })).toBeTruthy();
    expect(within(crumbs()).getByText('My club').getAttribute('aria-current')).toBe('page');
    expect(within(crumbs()).queryByRole('link')).toBeNull();
  });

  it('folds the sidebar to its icon rail from the toggle and with Ctrl+B, and remembers it', async () => {
    localStorage.removeItem('hcm-sidebar');
    await renderSignedIn(sampleData(), '#/roster');
    const sidebar = () => document.querySelector('[data-slot="sidebar"]')!;
    const toggle = screen.getByRole('button', { name: 'Toggle sidebar' });
    const open = sidebar().getAttribute('data-state');
    fireEvent.click(toggle);
    expect(sidebar().getAttribute('data-state')).not.toBe(open);
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(sidebar().getAttribute('data-state')).toBe(open);
    expect(localStorage.getItem('hcm-sidebar')).toBe(open === 'expanded' ? 'open' : 'collapsed');
    localStorage.removeItem('hcm-sidebar');
  });
});

describe('the account menu', () => {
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

describe('the club switcher', () => {
  it('names the club with its status and acreage, and opens a menu of the clubs', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const club = sampleData().club!;
    const trigger = await screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) });
    expect(trigger.textContent).toContain(club.name);
    expect(trigger.textContent).toMatch(/· [\d,]+ acres$/);
    expect(trigger.querySelector('[data-slot="club-status-dot"]')).toBeTruthy();
    pressMenuTrigger(trigger);
    const menu = await screen.findByRole('menu');
    // The club first (its actions follow, clubSettings.test.tsx).
    const item = within(menu).getAllByRole('menuitem')[0]!;
    expect(item.getAttribute('href')).toBe(pageHref(PAGES[0].path));
    expect(item.textContent).toContain(club.name);
  });

  it('sits in a landmark of its own, Create club too before there is a club (#447 axe region)', async () => {
    await renderSignedIn({ ...sampleData(), club: null });
    const clubs = screen.getByRole('navigation', { name: CLUB_SWITCHER.clubs });
    const create = await within(clubs).findByRole('link', { name: CREATE_CLUB.action });
    expect(create.getAttribute('href')).toBe(pageHref(PAGES[0].path));
  });
});

describe('the layouts', () => {
  it("tells a map page its height on every layout, from the shell's one variable", async () => {
    await renderSignedIn(sampleData(), '#/club');
    const main = document.getElementById('main')!;
    // A phone (the tab bar), and beside the sidebar (under the 48 px topbar, My club too).
    expect(main.className).toContain(`[${SHELL_VIEW_HEIGHT}:calc(100dvh-var(--ui-tab-bar)`);
    expect(main.className).toContain(
      `docked:[${SHELL_VIEW_HEIGHT}:calc(100dvh-var(--spacing)*16-2px)]`,
    );
    // My club takes that height whole.
    expect(
      document.querySelector(slot('clubView'))!.classList.contains(`h-(${SHELL_VIEW_HEIGHT})`),
    ).toBe(true);
    go('#/stands');
    await screen.findByRole('heading', { level: 1, name: 'Stands and zones' });
    // Under the 48 px topbar.
    expect(main.className).toContain(
      `docked:[${SHELL_VIEW_HEIGHT}:calc(100dvh-var(--spacing)*16-2px)]`,
    );
  });

  it('keeps every layout clear of the notch and the home indicator (viewport-fit=cover)', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const main = document.getElementById('main')!;
    for (const side of ['top', 'right', 'bottom', 'left'])
      expect(main.className).toContain(`env(safe-area-inset-${side})`);
    expect(tabs().className).toContain('pb-[env(safe-area-inset-bottom)]');
  });
});

describe('signing out', () => {
  it('goes back to sign in with no hash and no "session expired", and revokes the session', async () => {
    const { auth } = await renderSignedIn(sampleData(), '#/roster');
    const revoke = vi.spyOn(auth, 'revoke');
    await signOutFromMenu();
    expect(await screen.findByRole('heading', { level: 1, name: signInCopy.title })).toBeTruthy();
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe(ADMIN_PATH);
    expect(screen.queryByText(SESSION_EXPIRED)).toBeNull();
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
  });
});

describe('dialogs', () => {
  it('open modally and take focus, so the page behind is inert until they close', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    await renderSignedIn(sampleData(), '#/roster');
    const more = within(tabs()).getByRole('button', { name: MORE_LABEL });
    // The More tab says whether its sheet is open, and which element the sheet is.
    expect(more.getAttribute('aria-expanded')).toBe('false');
    const sheetId = more.getAttribute('aria-controls')!;
    expect(document.getElementById(sheetId)?.tagName).toBe('DIALOG');
    more.focus();
    fireEvent.click(more);
    const dialog = await screen.findByRole('dialog', { name: MORE_LABEL });
    expect(dialog.id).toBe(sheetId);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    // showModal() makes everything outside the dialog inert: Tab can only reach its controls
    // (checked in a real browser by scripts/shoot.ts). Focus moves into the sheet.
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Focus is back on the tab that opened it.
    expect(document.activeElement).toBe(more);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    showModal.mockRestore();
  });
});

describe('accessibility of every page', () => {
  it.each(PAGES.map((p) => [p.label, p.path] as const))(
    '%s has no serious or critical axe issue',
    async (label, path) => {
      const { container } = await renderSignedIn(sampleData(), pageHref(path));
      const serious = (await axeViolations(container)).filter((v) =>
        /\((serious|critical)\)/.test(v),
      );
      expect({ label, serious }).toEqual({ label, serious: [] });
    },
  );

  it('focuses the page heading after moving to another page', async () => {
    await renderSignedIn();
    go('#/billing');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Billing' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
