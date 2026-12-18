// What each page shows when its data fails to load, before there is a club, and before the club is
// on the map (UI Director, 2026-12-11, Must fix 2 to 4): the map stays, errors say what failed and
// why, no page says "still loading" and "could not load" at once, and the keyboard never lands
// on a stop it cannot see.
import { ClubApiRequestError, loadFailedMessage } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { EXPORT_CSV, EXPORT_UNAVAILABLE, REFRESH } from '../pages/harvestsCopy';
import { ACTIVE_INVITES } from '../pages/rosterCopy';
import { NO_SUN_YET } from '../club/myClubCopy';
import { groundFocusRing } from '../map/classes';
import { slot } from '../map/slots';
import { afterKeptReads, go, renderSignedIn } from '../testing/app';
import { fakeClubClient, offline, sampleData } from '../testing/fakeClubApi';

const serverError = () => new ClubApiRequestError('internal', 500);
const map = () => screen.getByRole('application', { name: /^Map/ });

describe('error copy says what failed and why', () => {
  it('names the noun, and tells no connection from the club service failing', () => {
    expect(loadFailedMessage('the roster', offline())).toBe(
      "No connection, so the roster couldn't load. Reconnect and try again.",
    );
    expect(loadFailedMessage('the roster', serverError())).toBe(
      'The club service had a problem loading the roster. Try again.',
    );
    expect(loadFailedMessage('the roster', new ClubApiRequestError('forbidden', 403))).toBe(
      "Couldn't load the roster. Try again.",
    );
  });

  it('says it on the page that failed', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'listMembers').mockRejectedValue(serverError());
    await renderSignedIn(data, '#/roster', client);
    expect((await screen.findByRole('alert')).textContent).toContain(
      loadFailedMessage('the members', serverError()),
    );
    expect(screen.queryByText(/Could not load this/)).toBeNull();
  });
});

describe('My club when the club fails to load (a 500)', () => {
  it('keeps the map, with what went wrong over it and Try again', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const getClub = vi.spyOn(client, 'getClub').mockRejectedValue(serverError());
    await renderSignedIn(data, '#/club', client);
    expect(map()).toBeTruthy();
    const alert = await screen.findByText(loadFailedMessage('your club', serverError()));
    // Over the map, in its frame, never instead of it.
    expect(map().closest('section')!.contains(alert)).toBe(true);
    getClub.mockRestore();
    fireEvent.click(
      within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', {
        name: 'Try again',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: data.club!.name })).toBeTruthy();
  });

  it('keeps the club last loaded on the map when a reload fails', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    await renderSignedIn(data, '#/club', client);
    go('#/roster');
    await screen.findByRole('heading', { level: 1, name: 'Members' });
    vi.spyOn(client, 'getClub').mockRejectedValue(serverError());
    afterKeptReads();
    go('#/club');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Showing what was last loaded.');
    // The club's own map, its stands still on it.
    expect(map().getAttribute('aria-label')).toMatch(new RegExp(`^Map of ${data.club!.name}`));
    expect(document.querySelectorAll(slot('stand')).length).toBeGreaterThan(0);
  });
});

describe('Harvests', () => {
  it('with no club shows only its header and what to do first', async () => {
    await renderSignedIn({ ...sampleData(), club: null }, '#/harvests');
    expect(await screen.findByText(/Create your club first/)).toBeTruthy();
    expect(screen.queryByLabelText('Season')).toBeNull();
    expect(screen.queryByRole('button', { name: EXPORT_CSV })).toBeNull();
    expect(screen.queryByRole('button', { name: REFRESH })).toBeNull();
  });

  it('never says "still loading" beside a failure', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'listHarvests').mockRejectedValue(serverError());
    await renderSignedIn(data, '#/harvests', client);
    expect((await screen.findByRole('alert')).textContent).toContain(
      loadFailedMessage('the harvests', serverError()),
    );
    expect(screen.queryByText(EXPORT_UNAVAILABLE.loading)).toBeNull();
    expect(screen.getAllByText(EXPORT_UNAVAILABLE.failed).length).toBeGreaterThan(0);
  });

  it('says a refused custom range inside the open date popover, so it is never covered', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(screen.getByLabelText('Season'), { target: { value: 'custom' } });
    const dates = await screen.findByRole('dialog', { name: 'Season dates' });
    fireEvent.change(within(dates).getByLabelText('Season starts'), {
      target: { value: '2025-01-01' },
    });
    fireEvent.change(within(dates).getByLabelText('Season ends'), {
      target: { value: '2026-06-01' },
    });
    const alert = await within(dates).findByRole('alert');
    expect(alert.textContent).toMatch(/Pick a season of up to a year/);
    // Said once: not again on the page under the popover.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});

describe('My club before the club is on the map', () => {
  it('says when the sun times come instead of dashes, with no pill', async () => {
    const data = sampleData();
    data.properties = [];
    data.stands = [];
    data.zones = [];
    data.club = { ...data.club! };
    delete data.club.boundary;
    delete data.club.acreage;
    await renderSignedIn(data, '#/club');
    expect(await screen.findByText(NO_SUN_YET)).toBeTruthy();
    expect(screen.queryByText(/not known/)).toBeNull();
    expect(document.querySelector(slot('pill'))).toBeNull();
  });
});

describe('keyboard', () => {
  it("rings the map's focus over the ground, and keeps stands and zone names out of the Tab order", async () => {
    await renderSignedIn(sampleData(), '#/club');
    const ground = map();
    expect(ground.getAttribute('tabindex')).toBe('0');
    for (const part of groundFocusRing.split(' ')) expect(ground.classList).toContain(part);
    const marks = [
      ...document.querySelectorAll(slot('stand')),
      ...document.querySelectorAll(slot('zoneButton')),
    ].filter((m) => m.getAttribute('role') === 'button');
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) expect(mark.getAttribute('tabindex')).toBe('-1');
  });

  it("makes Members' table one Tab stop, its scroll region with a ring", async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const region = await screen.findByRole('region', { name: 'Club members' });
    expect(region.getAttribute('tabindex')).toBe('0');
    const panel = region.closest('[role="tabpanel"]')!;
    await waitFor(() => expect(panel.getAttribute('tabindex')).toBe('-1'));
  });
});

describe('a section that loads on its own', () => {
  it('holds the Active invites rows in their shape while they load, never a spinner', async () => {
    const data = sampleData();
    const client = fakeClubClient(data);
    const listInvites = client.listInvites.bind(client);
    const waiting: (() => void)[] = [];
    vi.spyOn(client, 'listInvites').mockImplementation(
      (id) => new Promise((resolve) => waiting.push(() => resolve(listInvites(id)))),
    );
    const shown = renderSignedIn(data, '#/roster', client);
    await screen.findByRole('heading', { name: ACTIVE_INVITES.title }, { timeout: 5000 });
    expect(screen.getByText(ACTIVE_INVITES.loading)).toBeTruthy();
    await waitFor(() =>
      expect(document.querySelectorAll('[aria-busy="true"] ul[aria-hidden] li')).toHaveLength(2),
    );
    expect(document.querySelector('[data-slot="spinner"]')).toBeNull();
    vi.mocked(client.listInvites).mockImplementation(listInvites);
    waiting.forEach((answer) => answer());
    await shown;
    expect(await screen.findByText(ACTIVE_INVITES.none)).toBeTruthy();
  });
});
