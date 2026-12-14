// Switch clubs or create another club (job A19): the club switcher lists every club the account is
// in with its role; choosing one makes it the club shown, kept on this device, offline too for a
// club loaded before; Create another club reuses My club's form, and at the club limit the menu
// says why in place of the button; leaving or deleting the club shown falls back to another.
import {
  CLUB_LIMIT_REACHED,
  CLUB_SWITCHER,
  ClubApiRequestError,
  ClubSession,
  CREATE_CLUB,
  DELETE_CLUB,
  LEAVE_CLUB,
  MEMBER_ROLE_LABELS,
  memoryTokenStore,
  NO_CONNECTION,
} from '@huntclub/shared';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { adminApi } from '../api/admin';
import { ClubChoice } from '../api/clubChoice';
import { CLUB_CHOICE_KEY } from '../api/clubChoiceStore';
import { App } from '../App';
import { CLUB_LABEL, SWITCHER_MENU } from '../shell/ClubSwitcher';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { renderSignedIn, settled } from '../testing/app';
import {
  fakeClubClient,
  fakeCognitoAuth,
  fakeTokens,
  OTHER_CLUBS,
  otherClub,
  sampleData,
  SIGNED_IN,
} from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { pressMenuTrigger } from '../testing/shell';

const SAMPLE = sampleData().club!.name;
const [CEDAR, PINE] = OTHER_CLUBS.map((c) => c.name) as [string, string];

/** The sample club (Dale runs it), Cedar Bottom Lease (a member) and Pine Hollow Camp (made by Dale). */
function threeClubs(): MemoryClubData {
  const data = sampleData();
  data.otherClubs = [otherClub(0, 'member', false), otherClub(1, 'admin', true)];
  return data;
}

/** All three made by Dale: the most one account may create. */
function atLimit(): MemoryClubData {
  const data = sampleData();
  data.club = { ...data.club!, createdBy: SIGNED_IN.userId };
  data.otherClubs = [otherClub(0, 'admin', true), otherClub(1, 'admin', true)];
  return data;
}

const trigger = () => screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) });

/** Opens the switcher's menu. */
async function openSwitcher() {
  pressMenuTrigger(await trigger());
  return screen.findByRole('menu');
}

/** Chooses `name` in the switcher, and waits for its My club. */
async function switchTo(name: string) {
  const menu = await openSwitcher();
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${name}`) }));
  await screen.findByRole('heading', { level: 1, name });
}

const offline = () => new ClubApiRequestError('network', 0);

it('lists every club with the role in it, the one shown first and checked', async () => {
  const { container } = await renderSignedIn(threeClubs(), '#/club');
  const menu = await openSwitcher();
  expect(within(menu).getByText(SWITCHER_MENU.clubs)).toBeTruthy();
  const items = within(menu).getAllByRole('menuitem');
  const clubs = items.slice(0, 3);
  expect(clubs.map((i) => i.textContent)).toEqual([
    expect.stringContaining(`${SAMPLE}${MEMBER_ROLE_LABELS.admin}`),
    expect.stringContaining(`${CEDAR}${MEMBER_ROLE_LABELS.member}`),
    expect.stringContaining(`${PINE}${MEMBER_ROLE_LABELS.admin}`),
  ]);
  expect(clubs[0]!.getAttribute('aria-current')).toBe('true');
  expect(clubs[0]!.textContent).toContain(CLUB_SWITCHER.current);
  expect(clubs[0]!.querySelector('svg.lucide-check')).toBeTruthy();
  expect(clubs.slice(1).map((i) => i.getAttribute('aria-current'))).toEqual([null, null]);
  expect(items.at(-1)!.textContent).toBe(SWITCHER_MENU.createAnother);
  expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
});

it('makes the club chosen the one shown, on the page open, and keeps it on this device', async () => {
  const data = threeClubs();
  await renderSignedIn(data, '#/roster');
  const menu = await openSwitcher();
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${CEDAR}`) }));
  // The page stays, now about Cedar Bottom Lease: its switcher, breadcrumb and roster.
  await waitFor(async () => expect((await trigger()).textContent).toContain(CEDAR));
  await screen.findByRole('heading', { level: 1, name: 'Members' });
  await settled();
  expect(screen.getByRole('link', { name: CEDAR })).toBeTruthy();
  // A member's club: its own places only (no property line or Billing for them).
  const again = await openSwitcher();
  expect(within(again).queryByRole('menuitem', { name: SWITCHER_MENU.billing })).toBeNull();
  expect(within(again).queryByRole('menuitem', { name: SWITCHER_MENU.propertyLine })).toBeNull();
  expect(JSON.parse(localStorage.getItem(CLUB_CHOICE_KEY)!)).toEqual({
    userId: SIGNED_IN.userId,
    clubId: OTHER_CLUBS[0].id,
  });
});

it('opens on the club chosen last in a new tab, and asks the club service about it alone', async () => {
  const data = threeClubs();
  const client = fakeClubClient(data);
  const view = await renderSignedIn(data, '#/club', client);
  await switchTo(PINE);
  view.unmount();
  const getClub = vi.spyOn(client, 'getClub');
  const session = new ClubSession(fakeCognitoAuth(), memoryTokenStore(fakeTokens()));
  render(<App session={session} api={adminApi(client, session)} />);
  await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
  expect(await screen.findByRole('heading', { level: 1, name: PINE })).toBeTruthy();
  expect(getClub.mock.calls.map(([id]) => id)).toEqual(
    getClub.mock.calls.map(() => OTHER_CLUBS[1].id),
  );
});

it('switches with no connection to a club loaded before, and the menu still lists them all', async () => {
  const data = threeClubs();
  const client = fakeClubClient(data);
  await renderSignedIn(data, '#/club', client);
  await switchTo(CEDAR);
  await settled();
  // The signal goes.
  for (const call of ['listMyClubs', 'getClub', 'getSubscription', 'listMembers'] as const)
    vi.spyOn(client, call).mockRejectedValue(offline());
  await switchTo(SAMPLE);
  const menu = await openSwitcher();
  expect(
    within(menu)
      .getAllByRole('menuitem')
      .slice(0, 3)
      .map((i) => i.textContent),
  ).toEqual([
    expect.stringContaining(SAMPLE),
    expect.stringContaining(CEDAR),
    expect.stringContaining(PINE),
  ]);
});

it('says so in a toast when the switch fails, and the club shown stays', async () => {
  await renderSignedIn(threeClubs(), '#/club');
  // A prototype spy outlives the test: restored below.
  const choose = vi.spyOn(ClubChoice.prototype, 'choose').mockImplementation(() => {
    throw new Error('storage refused');
  });
  const menu = await openSwitcher();
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${CEDAR}`) }));
  await waitFor(() =>
    expect(
      screen.getAllByRole('alert').some((a) => a.textContent?.includes(CLUB_SWITCHER.failed)),
    ).toBe(true),
  );
  expect((await trigger()).textContent).toContain(SAMPLE);
  choose.mockRestore();
});

it("on a phone, lists the clubs in More's Club section: a tap on another shows it", async () => {
  await renderSignedIn(threeClubs(), '#/club');
  const tabs = screen.getByRole('navigation', { name: TAB_BAR_LABEL });
  fireEvent.click(within(tabs).getByRole('button', { name: MORE_LABEL }));
  const sheet = within(await screen.findByRole('dialog', { name: MORE_LABEL }));
  expect(sheet.getByRole('button', { name: SWITCHER_MENU.createAnother })).toBeTruthy();
  fireEvent.click(sheet.getByRole('button', { name: new RegExp(`^${CLUB_LABEL}: ${PINE}`) }));
  expect(await screen.findByRole('heading', { level: 1, name: PINE })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: MORE_LABEL })).toBeNull());
});

it("opens My club's create form from the switcher; the new club becomes the one shown", async () => {
  const data = threeClubs();
  await renderSignedIn(data, '#/roster');
  const menu = await openSwitcher();
  fireEvent.click(within(menu).getByRole('menuitem', { name: SWITCHER_MENU.createAnother }));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await screen.findByRole('heading', { level: 1, name: SWITCHER_MENU.createAnother });
  expect(screen.getByText(CREATE_CLUB.description)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(CREATE_CLUB.clubName), {
    target: { value: 'Willow Creek' },
  });
  fireEvent.change(screen.getByLabelText(CREATE_CLUB.yourName), {
    target: { value: 'Dale Morgan' },
  });
  fireEvent.change(screen.getByLabelText(CREATE_CLUB.yourInitials), { target: { value: 'DM' } });
  fireEvent.click(screen.getByRole('button', { name: CREATE_CLUB.action }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Willow Creek' })).toBeTruthy();
  await waitFor(async () => expect((await trigger()).textContent).toContain('Willow Creek'));
  const listed = within(await openSwitcher()).getAllByRole('menuitem');
  expect(listed.slice(0, 4).map((i) => i.textContent)).toEqual([
    expect.stringContaining('Willow Creek'),
    expect.stringContaining(SAMPLE),
    expect.stringContaining(CEDAR),
    expect.stringContaining(PINE),
  ]);
  expect(data.otherClubs!.map((c) => c.club?.name)).toContain('Willow Creek');
});

it('at the club limit, says so in plain words in place of the button', async () => {
  const { container } = await renderSignedIn(atLimit(), '#/club');
  const menu = await openSwitcher();
  expect(within(menu).queryByRole('menuitem', { name: SWITCHER_MENU.createAnother })).toBeNull();
  expect(within(menu).getByText(CLUB_LIMIT_REACHED)).toBeTruthy();
  expect(CLUB_LIMIT_REACHED).toContain('3 clubs');
  // The menu's description: heard as it opens.
  const described = document.getElementById(menu.getAttribute('aria-describedby')!);
  expect(described?.textContent).toBe(CLUB_LIMIT_REACHED);
  expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
});

it("says the club service's club_limit refusal when this browser could not know", async () => {
  const data = threeClubs();
  const client = fakeClubClient(data);
  vi.spyOn(client, 'createClub').mockRejectedValue(new ClubApiRequestError('club_limit', 409));
  await renderSignedIn(data, '#/club', client);
  fireEvent.click(
    within(await openSwitcher()).getByRole('menuitem', { name: SWITCHER_MENU.createAnother }),
  );
  await screen.findByRole('heading', { level: 1, name: SWITCHER_MENU.createAnother });
  for (const [label, value] of [
    [CREATE_CLUB.clubName, 'Willow Creek'],
    [CREATE_CLUB.yourName, 'Dale Morgan'],
    [CREATE_CLUB.yourInitials, 'DM'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: CREATE_CLUB.action }));
  expect((await screen.findByRole('alert')).textContent).toBe(CLUB_LIMIT_REACHED);
});

it('needs a connection, and says so in the words every form uses', async () => {
  const data = threeClubs();
  const client = fakeClubClient(data);
  vi.spyOn(client, 'createClub').mockRejectedValue(offline());
  await renderSignedIn(data, '#/club', client);
  fireEvent.click(
    within(await openSwitcher()).getByRole('menuitem', { name: SWITCHER_MENU.createAnother }),
  );
  await screen.findByRole('heading', { level: 1, name: SWITCHER_MENU.createAnother });
  for (const [label, value] of [
    [CREATE_CLUB.clubName, 'Willow Creek'],
    [CREATE_CLUB.yourName, 'Dale Morgan'],
    [CREATE_CLUB.yourInitials, 'DM'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: CREATE_CLUB.action }));
  expect((await screen.findByRole('alert')).textContent).toBe(NO_CONNECTION);
});

it('leaving the club shown falls back to another of the account’s clubs', async () => {
  await renderSignedIn(threeClubs(), '#/club');
  await switchTo(CEDAR);
  window.location.hash = '#/settings';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  const danger = await screen.findByRole('region', { name: 'Danger zone' });
  fireEvent.click(within(danger).getByRole('button', { name: LEAVE_CLUB.action }));
  const dialog = await screen.findByRole('alertdialog', { name: LEAVE_CLUB.title(CEDAR) });
  fireEvent.click(within(dialog).getByRole('button', { name: LEAVE_CLUB.action }));
  // The account's first club it runs.
  expect(await screen.findByRole('heading', { level: 1, name: SAMPLE })).toBeTruthy();
  await waitFor(async () => expect((await trigger()).textContent).toContain(SAMPLE));
  const left = within(await openSwitcher()).getAllByRole('menuitem');
  expect(left.some((i) => i.textContent?.includes(CEDAR))).toBe(false);
  expect(localStorage.getItem(CLUB_CHOICE_KEY)).toBeNull();
});

it('deleting the only club leaves the no-club state: Create club', async () => {
  const data = sampleData();
  data.subscription = { ...data.subscription!, status: 'canceled' };
  await renderSignedIn(data, '#/settings');
  const danger = await screen.findByRole('region', { name: 'Danger zone' });
  fireEvent.click(within(danger).getByRole('button', { name: DELETE_CLUB.action }));
  const dialog = await screen.findByRole('alertdialog', { name: DELETE_CLUB.title(SAMPLE) });
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: SAMPLE } });
  fireEvent.click(within(dialog).getByRole('button', { name: DELETE_CLUB.action }));
  await waitFor(() =>
    expect(
      within(screen.getByRole('navigation', { name: ADMIN_NAV_LABEL }).parentElement!).queryByRole(
        'button',
        { name: new RegExp(`^${CLUB_LABEL}: `) },
      ),
    ).toBeNull(),
  );
  expect(await screen.findAllByRole('link', { name: CREATE_CLUB.action })).not.toHaveLength(0);
});
