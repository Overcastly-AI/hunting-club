import {
  THEME_ATTRIBUTE,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
} from '@huntclub/design';
import { SAFE_AREA } from '@huntclub/design';
import { globalCss } from '../theme/css';
import { SHELL_BARS_QUERY } from '../components/ui/styles/shared';
import { ADMIN_PATH, emailStandInName, LEGAL_PATHS, signInCopy } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SESSION_EXPIRED } from '../App';
import { BILLING_ALERT_LABELS } from '../billingStatus';
import { axeViolations } from '../components/ui/__tests__/axe';
import { accountIdentity } from '../shell/Account';
import { MORE_LABEL } from '../shell/Shell';
import { PAGES, pageHref } from '../shell/routes';
import { go, renderSignedIn } from '../testing/app';
import { sampleData, SIGNED_IN } from '../testing/fakeClubApi';
import { accountButton, openAccountMenu, signOutFromMenu } from '../testing/shell';

const nav = () => screen.getByRole('navigation', { name: 'Club admin' });

describe('navigation', () => {
  it('lists every page in order, marks the current one, and keeps a More slot for phones', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    const links = within(nav()).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(PAGES.map((p) => p.label));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(PAGES.map((p) => pageHref(p.path)));
    expect(links.filter((a) => a.getAttribute('aria-current') === 'page')).toEqual([
      within(nav()).getByRole('link', { name: 'Harvests' }),
    ]);
    // The phone's fifth tab: it opens a sheet with the pages that do not fit and the account.
    expect(within(nav()).getByRole('button', { name: MORE_LABEL })).toBeTruthy();
  });

  it('opens the More sheet with Map packs, Billing and the account, and names a page inside it', async () => {
    await renderSignedIn(sampleData(), '#/maps');
    const more = within(nav()).getByRole('button', {
      name: new RegExp(`^${MORE_LABEL} ?, current page: Map packs$`),
    });
    fireEvent.click(more);
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    const pages = within(
      within(sheet).getByRole('navigation', { name: 'More pages' }),
    ).getAllByRole('link');
    expect(pages.map((a) => a.textContent)).toEqual(['Map packs', 'Billing']);
    expect(within(sheet).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('link', { name: 'Billing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
  });

  it('closes the More sheet when the page changes another way (Back, a link on the page)', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    fireEvent.click(within(nav()).getByRole('button', { name: MORE_LABEL }));
    await screen.findByRole('dialog', { name: MORE_LABEL });
    go('#/club');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
    expect(
      within(nav()).getByRole('button', { name: MORE_LABEL }).getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('puts the warning dot on Billing (and More) with its reason when payment is past due', async () => {
    const data = sampleData();
    await renderSignedIn({ ...data, subscription: { ...data.subscription!, status: 'past_due' } });
    const reason = BILLING_ALERT_LABELS.pastDue;
    expect(
      await within(nav()).findByRole('link', { name: new RegExp(`^Billing ?, ${reason}$`) }),
    ).toBeTruthy();
    expect(
      within(nav()).getByRole('button', { name: new RegExp(`^${MORE_LABEL} ?, ${reason}$`) }),
    ).toBeTruthy();
  });
});

describe('the account menu', () => {
  it("shows the member's saved name and initials, with the email in the menu", async () => {
    const data = sampleData();
    const me = data.members.find((m) => m.userId === SIGNED_IN.userId)!;
    me.initials = 'DX'; // saved initials win over ones from the name
    await renderSignedIn(data);
    const button = await accountButton();
    await waitFor(() => expect(within(button).getByText(me.displayName)).toBeTruthy());
    expect(button.querySelector('.ui-avatar')?.textContent).toBe('DX');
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
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    const button = await accountButton();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const menu = await openAccountMenu();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(within(menu).getByText(SIGNED_IN.email)).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Theme' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe(
      LEGAL_PATHS.privacy,
    );
    expect(within(menu).getByRole('link', { name: 'Terms' }).getAttribute('href')).toBe(
      LEGAL_PATHS.terms,
    );
    expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1);
    // Esc closes it and puts focus back on the button.
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('switches the theme at once and keeps the choice in this browser', async () => {
    await renderSignedIn();
    const menu = await openAccountMenu();
    fireEvent.click(within(menu).getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    fireEvent.click(within(menu).getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    // System: the device decides, so the attribute goes.
    fireEvent.click(within(menu).getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    localStorage.removeItem(THEME_STORAGE_KEY);
  });

  it('offers the same Theme control, with the same words, in the desktop menu and the phone More sheet', async () => {
    await renderSignedIn();
    const words = (group: HTMLElement) =>
      within(group)
        .getAllByRole('radio')
        .map((r) => r.closest('label')!.textContent);
    const expected = THEME_PREFERENCES.map((p) => THEME_PREFERENCE_LABELS[p]);
    const menu = await openAccountMenu();
    expect(words(within(menu).getByRole('group', { name: THEME_LABEL }))).toEqual(expected);
    fireEvent.keyDown(menu, { key: 'Escape' });
    fireEvent.click(within(nav()).getByRole('button', { name: MORE_LABEL }));
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    expect(words(within(sheet).getByRole('group', { name: THEME_LABEL }))).toEqual(expected);
  });
});

describe('the club switcher', () => {
  it('opens 4 px under its button, as wide as the rail, and full width under the phone top bar', () => {
    const css = globalCss();
    expect(css).toContain(
      '.shell-club .ui-popover__panel.shell-club__panel { top: calc(100% + var(--space-1)); left: 0; right: 0; width: auto;',
    );
  });
});

describe('phone layout', () => {
  const rulesUnder = (css: string, query: string) =>
    css.split(`@media ${query} {`).slice(1).join('');

  it('on its side keeps the top bar and tab bar (every tab, the club switcher and More), not the rail', () => {
    const css = globalCss();
    const bars = rulesUnder(css, SHELL_BARS_QUERY);
    expect(SHELL_BARS_QUERY).toBe(
      '(max-width: 639px), (max-width: 1023px) and (max-height: 479px)',
    );
    expect(bars).toMatch(/\.shell-nav \{ position: fixed; left: 0; right: 0; bottom: 0;/);
    expect(bars).toMatch(/\.shell-nav__slot--more \{ display: block; \}/);
    // The icon rail is for tablets tall enough to hold every item.
    expect(css).toContain(
      '@media (min-width: 640px) and (max-width: 1023px) and (min-height: 480px) {\n  .shell-side { width: 88px;',
    );
  });

  it('sizes sheets and menus to their contents, up to the full detent', () => {
    const css = globalCss();
    expect(css).toMatch(
      /\.ui-dialog \{ width: 100%; max-width: 100%; margin: auto 0 0; max-height: var\(--map-chrome-sheet-max\);/,
    );
    expect(rulesUnder(css, SHELL_BARS_QUERY)).toContain(
      '.shell-account .ui-popover__panel, .shell-club .ui-popover__panel.shell-club__panel {\n    max-height: calc(var(--map-chrome-sheet-max) - calc(56px + env(safe-area-inset-top, 0px)) - var(--space-2)); overflow-y: auto;',
    );
  });

  it('keeps each segment of a filter on one line, as wide as its words', () => {
    expect(globalCss()).toContain(
      '.ui-segment { flex: 1 1 auto; padding-inline: var(--space-2); white-space: nowrap; }',
    );
  });
});

describe('the notch and the home indicator (viewport-fit=cover)', () => {
  it('keeps every width clear of the safe-area insets, not only phones', () => {
    const css = globalCss();
    const media = (query: string) =>
      css
        .split(`@media ${query}`)
        .slice(1)
        .map((block) => block.slice(0, block.indexOf('\n}')))
        .join('');
    const tablet = media('(min-width: 640px) and (max-width: 1023px)');
    const desktop = media('(min-width: 1024px)');
    const phone = media('(max-width: 639px)');
    for (const [name, block] of [
      ['tablet', tablet],
      ['desktop', desktop],
    ] as const) {
      // The rail or sidebar widens by the left inset; the content keeps clear of the right one.
      expect(block, name).toContain(`.shell-side { width: calc(`);
      expect(block, name).toContain(SAFE_AREA.left);
      expect(block, name).toMatch(
        new RegExp(
          `\\.shell-main--bleed \\{ padding: 0 ${escape(SAFE_AREA.right)} ${escape(SAFE_AREA.bottom)} 0; \\}`,
        ),
      );
    }
    expect(phone).toContain(`padding-top: ${SAFE_AREA.top}`);
  });

  it("sizes My club's map to the visible height (dvh, with a vh fallback) at every width", () => {
    const css = globalCss();
    expect(css).toContain(
      `height: calc(100vh - ${SAFE_AREA.bottom}); height: calc(100dvh - ${SAFE_AREA.bottom}); }`,
    );
    expect(css).not.toMatch(/\.clubview \{[^}]*height: 100vh;/);
  });
});

/** `text` for a RegExp. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
    const more = within(nav()).getByRole('button', { name: MORE_LABEL });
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
      await screen.findByRole('heading', { level: 1 });
      await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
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
