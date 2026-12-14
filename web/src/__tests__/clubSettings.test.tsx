// Club settings: where admins find it, and the page itself. Saving it: clubSettingsSave.test.tsx;
// location sharing: locationSharing.test.tsx; the club key: resetClubKey.test.tsx.
import {
  CLUB_SETTINGS,
  LOCATION_SHARING_TITLE,
  RESET_CLUB_KEY,
  ADMIN_PAGES,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { CLUB_ROW_LABEL } from '../shell/ClubRows';
import { CLUB_LABEL, SWITCHER_MENU } from '../shell/ClubSwitcher';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { CREATE_INVITE, INVITE_TITLE } from '../components/inviteCopy';
import { renderSignedIn } from '../testing/app';
import { SAMPLE_CLUB_ACRES, sampleData } from '../testing/fakeClubApi';
import { pressMenuTrigger } from '../testing/shell';
import { fakeClipboard } from '../testing/clipboard';
import { SETTINGS, type, words } from '../testing/clubSettings';

const nav = () => screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });

/** My club's map, with the editor it has open (data-editing). */
const clubView = () => document.querySelector(slot('clubView'));

describe('Club settings: where to find it', () => {
  it('sits in the sidebar right under My club, with its route, title and breadcrumb', async () => {
    const club = sampleData().club!;
    await renderSignedIn(sampleData(), SETTINGS);
    expect(
      await screen.findByRole('heading', { level: 1, name: CLUB_SETTINGS.title }),
    ).toBeTruthy();
    const links = within(nav()).getAllByRole('link');
    expect(links.slice(0, 2).map((a) => a.textContent)).toEqual(['My club', CLUB_SETTINGS.title]);
    const item = within(nav()).getByRole('link', { name: CLUB_SETTINGS.title });
    expect(item.getAttribute('href')).toBe(SETTINGS);
    expect(item.getAttribute('aria-current')).toBe('page');
    expect(item.getAttribute('data-active')).toBe('true');
    // The 16 px gear, as every sidebar item's icon.
    expect(item.querySelector('svg.lucide-settings')).toBeTruthy();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: club.name }).getAttribute('href')).toBe(
      '#/club',
    );
    expect(within(crumbs).getByText(CLUB_SETTINGS.title).getAttribute('aria-current')).toBe('page');
  });

  it("puts Club settings first in the phone's More sheet, under the club's own row", async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const tabs = screen.getByRole('navigation', { name: TAB_BAR_LABEL });
    // Never a tab of its own: the tab bar keeps its four pages and More.
    expect(within(tabs).queryByRole('link', { name: CLUB_SETTINGS.title })).toBeNull();
    fireEvent.click(within(tabs).getByRole('button', { name: MORE_LABEL }));
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    const rows = within(sheet).getAllByRole('link');
    expect(rows[0]!.textContent).toContain(`${CLUB_ROW_LABEL}: `);
    expect(rows[0]!.textContent).toContain(sampleData().club!.name);
    expect(rows[1]!.textContent).toBe(CLUB_SETTINGS.title);
    expect(rows[1]!.getAttribute('href')).toBe(SETTINGS);
    // A 48 row (listRow) with the gear and a chevron.
    expect(rows[1]!.className).toMatch(/h-list-row/);
    expect(rows[1]!.querySelector('svg.lucide-settings')).toBeTruthy();
    expect(rows[1]!.querySelector('svg.lucide-chevron-right')).toBeTruthy();
    expect(
      within(within(sheet).getByRole('navigation', { name: 'More pages' }))
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Map packs', 'Billing']);
    fireEvent.click(rows[1]!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
  });
});

describe('Club settings: the switcher', () => {
  it("lists the club's own places in the switcher menu, in order, between separators", async () => {
    const club = sampleData().club!;
    await renderSignedIn(sampleData(), '#/roster');
    const trigger = await screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) });
    pressMenuTrigger(trigger);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText(SWITCHER_MENU.clubs)).toBeTruthy();
    const items = within(menu).getAllByRole('menuitem');
    expect(items.slice(1).map((i) => i.textContent)).toEqual([
      SWITCHER_MENU.settings,
      SWITCHER_MENU.propertyLine,
      SWITCHER_MENU.billing,
      SWITCHER_MENU.createAnother,
    ]);
    // The current club, checked; then the separators either side of the club's actions.
    expect(items[0]!.textContent).toContain(club.name);
    expect(items[0]!.getAttribute('aria-current')).toBe('true');
    expect(items[0]!.querySelector('svg.lucide-check')).toBeTruthy();
    expect(within(menu).getAllByRole('separator')).toHaveLength(2);
    const [, settings, line, billing, another] = items;
    expect(settings!.getAttribute('href')).toBe(SETTINGS);
    expect(billing!.getAttribute('href')).toBe('#/billing');
    for (const [item, icon] of [
      [settings, 'settings'],
      [line, 'pen-line'],
      [billing, 'credit-card'],
      [another, 'plus'],
    ] as const) {
      expect(item!.querySelector(`svg.lucide-${icon}`)).toBeTruthy();
      expect(item!.className).toMatch(/min-h-sidebar-item/);
    }
    expect(menu.className).toMatch(/min-w-60/);
  });
});

describe('Club settings: its links', () => {
  it("Edit property line opens My club's property editor", async () => {
    await renderSignedIn(sampleData(), '#/roster');
    pressMenuTrigger(await screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }));
    const menu = await screen.findByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: SWITCHER_MENU.propertyLine }));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await waitFor(() => expect(clubView()?.getAttribute('data-editing')).toBe('property'));
  });

  it('Create another club shows the create form, and Cancel goes back to the club', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    pressMenuTrigger(await screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }));
    const menu = await screen.findByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: SWITCHER_MENU.createAnother }));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(
      await screen.findByRole('heading', { level: 1, name: SWITCHER_MENU.createAnother }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create club' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(clubView()).toBeTruthy());
  });
});

describe('Club settings: the page', () => {
  it("holds the club's sections in one column, the danger zone last", async () => {
    await renderSignedIn(sampleData(), SETTINGS);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      words.title,
      CLUB_SETTINGS.propertyLine.title,
      LOCATION_SHARING_TITLE,
      RESET_CLUB_KEY.section,
      CLUB_SETTINGS.summary.title,
      CLUB_SETTINGS.dangerZone,
    ]);
    const danger = screen.getByRole('region', { name: CLUB_SETTINGS.dangerZone });
    expect(within(danger).getByRole('button', { name: RESET_CLUB_KEY.action })).toBeTruthy();
    expect(danger.querySelector('[data-slot="card"]')!.className).toMatch(/border-destructive/);
    // 640 at most (the settings-column token), cards 24 apart.
    expect(danger.parentElement!.className).toMatch(/max-w-settings-column/);
    expect(danger.parentElement!.className).toMatch(/gap-6/);
  });

  it('shows the acreage, and the members and plan in one card, each row linked to where it is changed', async () => {
    await renderSignedIn(sampleData(), SETTINGS);
    const line = screen.getByRole('region', { name: CLUB_SETTINGS.propertyLine.title });
    expect(within(line).getByText(SAMPLE_CLUB_ACRES)).toBeTruthy();
    const summary = await screen.findByRole('region', { name: CLUB_SETTINGS.summary.title });
    // Named where it goes, then what it shows, with no stray period (UI Director, 2026-12-11).
    // (jsdom puts a space between the name's parts where a browser does not.)
    const members = await within(summary).findByRole('link', {
      name: /^Open Members ?: 3 members, 1 admin$/,
    });
    expect(members.textContent).toBe(
      `${CLUB_SETTINGS.summary.open} ${ADMIN_PAGES.roster}: 3 members, 1 admin`,
    );
    expect(members.getAttribute('href')).toBe('#/roster');
    const plan = within(summary).getByRole('link', { name: /^Open Billing ?: Active$/ });
    expect(plan.getAttribute('href')).toBe('#/billing');
  });
});

describe('Club settings: the Club ID and invite', () => {
  it('shows admins the Club ID for support, read only, with a button that copies it', async () => {
    const writeText = vi.fn(async () => undefined);
    fakeClipboard(writeText);
    const club = sampleData().club!;
    await renderSignedIn(sampleData(), SETTINGS);
    const summary = await screen.findByRole('region', { name: CLUB_SETTINGS.summary.title });
    const id = within(summary).getByRole('textbox', { name: CLUB_SETTINGS.clubId.label });
    expect((id as HTMLInputElement).value).toBe(club.id);
    expect((id as HTMLInputElement).readOnly).toBe(true);
    expect(id.getAttribute('aria-describedby')).toBeTruthy();
    expect(within(summary).getByText(CLUB_SETTINGS.clubId.hint)).toBeTruthy();
    fireEvent.click(within(summary).getByRole('button', { name: CLUB_SETTINGS.clubId.copy }));
    expect(await within(summary).findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(club.id);
    fakeClipboard(undefined);
  });

  it('Make a Club QR code opens the invite here, never a trip to Members (A13)', async () => {
    await renderSignedIn(sampleData(), SETTINGS);
    const codes = screen.getByRole('region', { name: RESET_CLUB_KEY.section });
    fireEvent.click(within(codes).getByRole('button', { name: CLUB_SETTINGS.qrCodes.open }));
    const dialog = await screen.findByRole('dialog', { name: INVITE_TITLE });
    fireEvent.click(within(dialog).getByRole('button', { name: CREATE_INVITE }));
    expect(await within(dialog).findByRole('img', { name: 'Club invite QR code' })).toBeTruthy();
    expect(window.location.hash).toBe(SETTINGS);
  });
});

describe('Club settings: the region and the name', () => {
  it('picks the radio region in plain words, the code small under it, offering where the property is', async () => {
    const data = sampleData();
    data.club = { ...data.club!, region: 'EU_868' };
    await renderSignedIn(data, SETTINGS);
    const region = await screen.findByLabelText<HTMLSelectElement>(words.region);
    expect(region.tagName).toBe('SELECT');
    expect(region.selectedOptions[0]!.textContent).toBe('Europe and the UK (868 MHz)');
    expect(screen.getByText(words.regionCode('EU_868'))).toBeTruthy();
    // The sample property is in the United States: offered, never switched silently.
    expect(screen.getByText(words.regionAway('United States and Canada (915 MHz)'))).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: words.useRegion('United States and Canada') }),
    );
    expect(region.value).toBe('US');
    expect(screen.queryByText(/Your property line is in/)).toBeNull();
  });

  it('a renamed club renames the property still named after it, so the map says the new name', async () => {
    const data = sampleData();
    data.properties = data.properties.map((p, i) =>
      i === 0 ? { ...p, name: data.club!.name } : p,
    );
    await renderSignedIn(data, SETTINGS);
    type(words.name, 'Cedar Hollow Hunt Club');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(words.saved)).toBeTruthy();
    expect(data.properties[0]!.name).toBe('Cedar Hollow Hunt Club');
  });

  it("Edit on the map opens My club's property editor", async () => {
    await renderSignedIn(sampleData(), SETTINGS);
    fireEvent.click(screen.getByRole('button', { name: CLUB_SETTINGS.propertyLine.edit }));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await waitFor(() => expect(clubView()?.getAttribute('data-editing')).toBe('property'));
  });
});
