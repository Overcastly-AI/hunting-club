import {
  APP_FEATURE_LEVEL,
  CLUB_DETAILS_PROBLEMS,
  CLUB_SETTINGS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  RESET_CLUB_KEY,
  ZONE_ONLY_RESET_PROMPT,
  zoneOnlyWaitsFor,
  ZONE_ONLY_WAITING_TITLE,
  ADMIN_PAGES,
  ClubApiRequestError,
  ZONE_ONLY_REFUSED,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { CLUB_ROW_LABEL } from '../shell/ClubRows';
import { CLUB_LABEL, SWITCHER_MENU } from '../shell/ClubSwitcher';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { CREATE_INVITE, INVITE_TITLE } from '../components/inviteCopy';
import { go, renderSignedIn } from '../testing/app';
import { asMember, fakeClubClient, SAMPLE_CLUB_ACRES, sampleData } from '../testing/fakeClubApi';
import { pressMenuTrigger } from '../testing/shell';
import { fakeClipboard } from '../testing/clipboard';

/** Club settings' route. */
const SETTINGS = '#/settings';
const nav = () => screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const words = CLUB_SETTINGS.details;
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

  it('saves the name, region and overdue alert, and the switcher and My club show the new name', async () => {
    const data = sampleData();
    await renderSignedIn(data, SETTINGS);
    expect(field(words.name).value).toBe(data.club!.name);
    expect(field(words.overdue).value).toBe(String(data.club!.overdueGraceMinutes));
    type(words.name, 'Cedar Hollow Hunt Club');
    type(words.region, 'EU_868');
    type(words.overdue, '60');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(words.saved)).toBeTruthy();
    expect(data.club).toMatchObject({
      name: 'Cedar Hollow Hunt Club',
      region: 'EU_868',
      overdueGraceMinutes: 60,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }).textContent,
      ).toContain('Cedar Hollow Hunt Club'),
    );
    go('#/club');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cedar Hollow Hunt Club' }),
    ).toBeTruthy();
  });

  it('refuses what the club would, inline, and focuses the first field to fix', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    const updateClub = vi.spyOn(client, 'updateClub');
    type(words.name, '  ');
    type(words.overdue, '800');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(CLUB_DETAILS_PROBLEMS.name)).toBeTruthy();
    expect(screen.getByText(CLUB_DETAILS_PROBLEMS.overdueGraceMinutes)).toBeTruthy();
    expect(field(words.name).getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(field(words.name)));
    expect(updateClub).not.toHaveBeenCalled();
  });

  it('says plainly when the save fails, and keeps what was typed', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    vi.spyOn(client, 'updateClub').mockRejectedValue(new Error('server'));
    type(words.name, 'Cedar Hollow');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect((await screen.findByRole('alert')).textContent).toBe(words.failed);
    expect(field(words.name).value).toBe('Cedar Hollow');
  });
});

/** Opens Club settings, leaves it, and lets another admin change the club while away. */
async function changedWhileAway() {
  const data = sampleData();
  const client = fakeClubClient(data, { slow: true });
  await renderSignedIn(data, SETTINGS, client);
  go('#/roster');
  await screen.findByRole('heading', { level: 1, name: ADMIN_PAGES.roster });
  data.club = {
    ...data.club!,
    region: 'EU_868',
    overdueGraceMinutes: 45,
    locationPolicy: 'zone',
  };
  // Back on Club settings: what was cached shows at once, then the club loads again.
  go(SETTINGS);
  await screen.findByRole('heading', { level: 1, name: CLUB_SETTINGS.title });
  return { data, client };
}

describe('Club settings: another admin changed the club meanwhile', () => {
  it('shows their values once the club loads again, and Save waits for it', async () => {
    await changedWhileAway();
    const save = () => screen.getByRole<HTMLButtonElement>('button', { name: words.save });
    expect(field(words.region).value).not.toBe('EU_868');
    expect(save().disabled).toBe(true);
    await waitFor(() => expect(field(words.region).value).toBe('EU_868'));
    expect(field(words.overdue).value).toBe('45');
    expect(save().disabled).toBe(false);
    await waitFor(async () =>
      expect(
        (
          await screen.findByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) })
        ).getAttribute('aria-checked'),
      ).toBe('true'),
    );
  });

  it("keeps the admin's own edit, and saves the other fields as the club has them now", async () => {
    const { data } = await changedWhileAway();
    type(words.name, 'Cedar Hollow');
    await waitFor(() => expect(field(words.region).value).toBe('EU_868'));
    expect(field(words.name).value).toBe('Cedar Hollow');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(words.saved)).toBeTruthy();
    expect(data.club).toMatchObject({
      name: 'Cedar Hollow',
      region: 'EU_868',
      overdueGraceMinutes: 45,
    });
  });
});

describe('Location sharing (Milestone 17)', () => {
  const zoneChoice = () =>
    screen.findByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) });

  it("waits for Zone only until every member's app knows it, naming who from the roster", async () => {
    const data = sampleData();
    data.members = data.members.map((m, i) =>
      i === 0 ? { ...m, appLevel: APP_FEATURE_LEVEL } : m,
    );
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const words = await screen.findByText(zoneOnlyWaitsFor(['Ruth Keller', 'Sam Ortiz']));
    expect(data.club?.locationPolicy ?? 'exact').toBe('exact');
    // Information, not an error (UI review 2026-12-08): a neutral status with its heading,
    // never the red alert of a failure.
    const notice = words.closest('[data-slot="alert"]')!;
    expect(notice.getAttribute('role')).toBe('status');
    expect(within(notice as HTMLElement).getByText(ZONE_ONLY_WAITING_TITLE)).toBeTruthy();
    expect(notice.className).not.toMatch(/destructive/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('calls the admin reading it "you", never by their own name (UI review 2026-12-09)', async () => {
    const data = sampleData();
    const me = data.members[0]!;
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const words = await screen.findByText(zoneOnlyWaitsFor(['Ruth Keller', 'Sam Ortiz'], true));
    expect(words.textContent).toMatch(/Waiting for you, Ruth Keller and Sam Ortiz:/);
    expect(words.textContent).not.toContain(me.displayName);
  });

  it('an admin sets Zone only once every member is up to date', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    await waitFor(() => expect(data.club?.locationPolicy).toBe('zone'));
    await waitFor(async () =>
      expect((await zoneChoice()).getAttribute('aria-checked')).toBe('true'),
    );
    // It saves the moment it is picked: said under the heading, and toasted (one save model).
    expect(screen.getByText(CLUB_SETTINGS.locationSharing.savesAtOnce)).toBeTruthy();
    expect(
      await screen.findByText(CLUB_SETTINGS.locationSharing.saved(LOCATION_POLICY_LABELS.zone)),
    ).toBeTruthy();
  });

  it.each([
    ['conflict', 409, ZONE_ONLY_REFUSED],
    ['forbidden', 403, CLUB_SETTINGS.locationSharing.failed],
  ] as const)(
    "says the club service's %s refusal in its own words, never the server's",
    async (code, status, said) => {
      const data = sampleData();
      data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
      const client = fakeClubClient(data);
      vi.spyOn(client, 'updateClub').mockRejectedValue(
        new ClubApiRequestError(code, status, 'raw server words'),
      );
      await renderSignedIn(data, SETTINGS, client);
      fireEvent.click(await zoneChoice());
      expect(await screen.findByText(said)).toBeTruthy();
      expect(screen.queryByText(/raw server words/)).toBeNull();
    },
  );

  it('recommends resetting the club key after the switch; Not now keeps the key', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const prompt = await screen.findByRole('alertdialog', { name: ZONE_ONLY_RESET_PROMPT.title });
    expect(data.club?.locationPolicy).toBe('zone');
    expect(within(prompt).getByText(ZONE_ONLY_RESET_PROMPT.body)).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.later }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.keyVersion ?? 1).toBe(1);
  });

  it('Reset key now from the Zone only prompt resets the club key', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const prompt = await screen.findByRole('alertdialog', { name: ZONE_ONLY_RESET_PROMPT.title });
    fireEvent.click(within(prompt).getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.reset }));
    await waitFor(() => expect(data.keyVersion).toBe(2));
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('a member reads the policy and cannot change it', async () => {
    const data = sampleData();
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, SETTINGS);
    expect(await screen.findByText(new RegExp(LOCATION_POLICY_SET_BY_ADMIN))).toBeTruthy();
    expect(
      screen.queryByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    ).toBeNull();
    // Nor is the club key theirs to reset, nor the Club ID theirs to hand to support.
    expect(screen.queryByRole('button', { name: RESET_CLUB_KEY.action })).toBeNull();
    expect(screen.queryByText(CLUB_SETTINGS.clubId.label)).toBeNull();
    expect(screen.queryByRole('button', { name: CLUB_SETTINGS.clubId.copy })).toBeNull();
  });
});

describe('Reset club key', () => {
  const openReset = async () => {
    fireEvent.click(await screen.findByRole('button', { name: RESET_CLUB_KEY.action }));
    return screen.findByRole('alertdialog', { name: RESET_CLUB_KEY.title });
  };

  it('says plainly what a reset means before it resets, and Keep the key changes nothing', async () => {
    const data = sampleData();
    await renderSignedIn(data, SETTINGS);
    const dialog = await openReset();
    for (const effect of RESET_CLUB_KEY.effects)
      expect(within(dialog).getByText(effect)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.keyVersion ?? 1).toBe(1);
  });

  it('resets the key on confirm and says to show members the new code', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    const resetClubKey = vi.spyOn(client, 'resetClubKey');
    const dialog = await openReset();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.confirm }));
    await waitFor(() => expect(data.keyVersion).toBe(2));
    expect(resetClubKey).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('keeps the dialog open with a plain reason when the reset fails', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    vi.spyOn(client, 'resetClubKey').mockRejectedValue(new Error('offline'));
    const dialog = await openReset();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(RESET_CLUB_KEY.failed);
    expect(screen.getByRole('alertdialog', { name: RESET_CLUB_KEY.title })).toBeTruthy();
  });
});
