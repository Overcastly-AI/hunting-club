// The Map packs page: the packs and their states, building one, a refused build, a club with no
// plan, a club with no property yet, its empty state, and the last list kept when offline.
import { ClubApiRequestError, MAP_PACK_CLUB_INACTIVE, type Polygon } from '@huntclub/shared';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { act, fireEvent, screen, within } from '@testing-library/react';
import type { WebClubServices } from '../cloud';
import { START_BUILD } from '../pages/MapPackBuild';
import { DRAW_LINE_FIRST, PLAN_NEEDED } from '../pages/MapPacks';
import { go, servicesFor, signInAt } from '../testing/app';
import { fakeClubClient, offline, sampleData } from '../testing/fakeClubApi';
import { buildButton, openBuildDialog, packCards, packList, startBuild } from '../testing/mapPacks';

/** An Empty block (a page's empty state). */
const EMPTY = '[data-slot="empty"]';

async function openMaps(data = sampleData(), services?: WebClubServices) {
  await signInAt('#/maps', data, services);
}

describe('the map packs list', () => {
  it('lists packs with their status, size and reason', async () => {
    await openMaps();
    expect(await packCards()).toEqual([
      ['Aerial', 'Failed', 'Failed November 12, 2026', 'USGS did not answer'],
      ['Topo', 'Ready', 'Built November 20, 2026 · 12 MB'],
    ]);
  });

  it('passes axe with the build Dialog open', async () => {
    await openMaps();
    const dialog = await openBuildDialog();
    expect(within(dialog).getByRole('list', { name: 'Estimate' })).toBeTruthy();
    expect(await axeViolations(dialog)).toEqual([]);
  });

  it('shows the estimate, starts a build, and then shows it building', async () => {
    // Slow, so the list read after the build is the reloaded one, not the list before it.
    await openMaps(sampleData(), servicesFor(fakeClubClient(sampleData(), { slow: true })));
    const dialog = await openBuildDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Aerial' }));
    expect(within(dialog).getByRole('list', { name: 'Estimate' }).textContent).toMatch(
      /Map tilesAbout [\d,]+DownloadAbout [\d.]+ [KM]B/,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: START_BUILD }));
    await screen.findByText(/A map pack is being built/);
    expect((await packCards())[0]).toEqual(['Aerial', 'Being built', 'Started November 13, 2026']);
    expect(buildButton().disabled).toBe(true); // one build at a time
  });
});

describe('a refused build', () => {
  it('explains a build refused because another one is running', async () => {
    const client = fakeClubClient(sampleData());
    vi.spyOn(client, 'requestMapPack').mockRejectedValue(new ClubApiRequestError('conflict', 409));
    await openMaps(sampleData(), servicesFor(client));
    await startBuild();
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /already being built.*up to 15 minutes/,
    );
  });

  it("never shows the club service's own words for a refused build", async () => {
    const client = fakeClubClient(sampleData());
    vi.spyOn(client, 'requestMapPack').mockRejectedValue(
      new ClubApiRequestError('invalid', 400, 'raw server words'),
    );
    await openMaps(sampleData(), servicesFor(client));
    await startBuild();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toContain('raw server words');
    expect(alert.textContent).toMatch(/^\S.*\. \S.*\.$/); // what happened, then what to do
  });
});

it('refuses a property too big for one pack before asking the club service', async () => {
  const data = sampleData();
  const huge: Polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [-91, 40],
        [-91, 41],
        [-90, 41],
        [-91, 40],
      ],
    ],
  };
  await openMaps({
    ...data,
    properties: data.properties.map((p) => ({ ...p, boundary: huge })),
  });
  expect((await screen.findByRole('alert')).textContent).toMatch(/Too big for one map pack/);
  expect(buildButton().disabled).toBe(true);
});

describe('a club with no plan', () => {
  it('shows the paid state up front, with the way to Billing, for a club with no plan', async () => {
    await openMaps({ ...sampleData(), subscription: null });
    const plate = (await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!;
    expect(plate.textContent).toMatch(/Start the 14-day free trial in Billing/);
    expect(
      within(plate as HTMLElement)
        .getByRole('link', { name: 'Go to Billing' })
        .getAttribute('href'),
    ).toBe('#/billing');
    expect(screen.queryByRole('button', { name: 'Build map pack' })).toBeNull();
    expect(screen.queryByText(/Build map pack above/)).toBeNull();
  });

  it('asks a lapsed club to renew, and keeps the packs it built', async () => {
    const data = sampleData();
    await openMaps({ ...data, subscription: { ...data.subscription!, status: 'canceled' } });
    expect((await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!.textContent).toMatch(
      /Renew the club plan in Billing/,
    );
    expect((await packCards()).length).toBe(2);
  });

  it('turns a 403 club_inactive from the build into the same paid state, keeping the club', async () => {
    const client = fakeClubClient(sampleData());
    const listMyClubs = vi.spyOn(client, 'listMyClubs');
    vi.spyOn(client, 'requestMapPack').mockRejectedValue(
      new ClubApiRequestError('club_inactive', 403, MAP_PACK_CLUB_INACTIVE),
    );
    await openMaps(sampleData(), servicesFor(client));
    await startBuild();
    const plate = (await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!;
    expect(plate.textContent).toMatch(/Renew the club plan in Billing/);
    expect(screen.queryByText(/Could not start the map pack/)).toBeNull();
    expect(screen.queryByText(/access to this club/)).toBeNull();
    // Not an access refusal: the club stays chosen (no fresh lookup of the account's clubs).
    const lookups = listMyClubs.mock.calls.length;
    go('#/maps');
    await packList();
    expect(listMyClubs.mock.calls.length).toBe(lookups);
  });
});

describe('before there is a property', () => {
  it('asks for a property first', async () => {
    const data = sampleData();
    await openMaps({ ...data, properties: [] });
    const ask = (await screen.findByText('Add a property first')).closest(EMPTY)!;
    // It points to the draw tool on My club's map.
    expect(within(ask as HTMLElement).getByText(DRAW_LINE_FIRST)).toBeTruthy();
    expect(
      within(ask as HTMLElement)
        .getByRole('link', { name: 'Go to My club' })
        .getAttribute('href'),
    ).toBe('#/club');
    expect(screen.queryByRole('button', { name: 'Build map pack' })).toBeNull();
  });

  it('tells an empty list to add a property when there is no build control', async () => {
    const data = sampleData();
    await openMaps({ ...data, properties: [], mapPacks: [] });
    expect(await screen.findByText(/Add a property on the My club map first/)).toBeTruthy();
    expect(screen.queryByText(/Build map pack above/)).toBeNull();
  });

  it('tells an empty list to build one above when the build control is there', async () => {
    await openMaps({ ...sampleData(), mapPacks: [] });
    expect(await screen.findByText(/Use Build map pack above/)).toBeTruthy();
    expect(screen.queryByText(/Add a property on the My club map first/)).toBeNull();
  });
});

it('puts a page’s empty state under its header, in the page column, with what to do next', async () => {
  await signInAt('#/maps', { ...sampleData(), mapPacks: [] });
  const empty = (await screen.findByText('No map packs yet')).closest(EMPTY) as HTMLElement;
  expect(empty.dataset.placement).toBe('page');
  // Not centred in a void: left aligned like the header, at the top, as wide as its line.
  expect(empty.className).not.toMatch(/\bjustify-center\b|\btext-center\b|\bflex-1\b/);
  expect(empty.className).toMatch(/\bitems-start\b/);
  expect(empty.className).toMatch(/\bmax-w-measure\b/);
  // In the page, after its header, inside the capped content column.
  const page = screen.getByRole('region', { name: 'Map packs' });
  expect(page.contains(empty)).toBe(true);
  const header = page.querySelector('[data-slot="page-header"]')!;
  expect(header.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(empty.closest('.max-w-page')).toBeTruthy();
  expect(within(empty).getAllByRole('listitem').length).toBeGreaterThan(0);
});

it('keeps the last roster, stands and map packs on screen when the connection drops', async () => {
  const client = fakeClubClient(sampleData());
  await signInAt('#/maps', undefined, servicesFor(client));
  expect(await packList()).toBeTruthy();
  vi.spyOn(client, 'listMapPacks').mockRejectedValue(offline());
  // The list checks again when the tab comes back.
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  expect((await screen.findByRole('status')).textContent).toMatch(/No connection/);
  expect(await packList()).toBeTruthy();
});

it('asks for a club before map packs', async () => {
  await signInAt('#/maps', { ...sampleData(), club: null });
  expect(await screen.findByText(/Create your club first/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Go to My club' }).getAttribute('href')).toBe('#/club');
});
