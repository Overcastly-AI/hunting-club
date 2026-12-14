// The Stands and zones page: its lists and their counts, its tables, its map on My club's
// basemap, and showing what it last loaded while it loads again or after a failed load.
import { buildMapStyle, CLUB_MAP_LAYER_CHOICES } from '@huntclub/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { LOADING_LABEL } from '../components/Loading';
import { slot } from '../map/slots';
import { BUSY, findLoaded, go, renderApp, servicesFor, signInAt } from '../testing/app';
import { creditOf, shownCredit } from '../testing/credit';
import { fakeClubClient, offline, sampleData } from '../testing/fakeClubApi';
import { groundLoaded, isClubLayer } from '../testing/fakeGround';
import { signIn } from '../testing/shell';

/** The Stands page's table of stands as it shows now (maybe what it last loaded). */
const standsTable = () => screen.getByRole('table', { name: 'Stands' });

/**
 * The Stands page's table of stands, once it shows loaded. A stand's name is also drawn on the
 * map beside it, so a test reads names from the table.
 */
const standsList = () => findLoaded(standsTable);

describe('the Stands page', () => {
  it('lists stands with plain-language types, and zones', async () => {
    await signInAt('#/stands');
    const stands = within(await standsList());
    expect(stands.getByText('Big Oak Ladder')).toBeTruthy();
    expect(stands.getByText(/Tree stand/)).toBeTruthy();
    expect(screen.getAllByText('North 40').length).toBeGreaterThan(0);
    // The header counts them, and says every member's map has them (redesign spec 6.6).
    const heading = screen.getByRole('heading', { level: 1, name: 'Stands and zones' });
    const description = heading.closest('[data-slot="page-header"]')!.textContent;
    expect(description).toMatch(
      /3 stands and 2 zones( on [\d,]+ acres)?\. Every member's map has them\./,
    );
  });

  it('heads the stands and zones lists with their counts', async () => {
    await signInAt('#/stands');
    await screen.findByRole('heading', { level: 2, name: 'Stands 3' });
    expect(screen.getByRole('heading', { level: 2, name: 'Zones 2' })).toBeTruthy();
  });

  it('puts each table in a labelled scroll region, and stacks its rows on a phone', async () => {
    renderApp();
    await signIn();
    for (const [hash, name] of [
      ['#/roster', 'Club members'],
      ['#/stands', 'Stands'],
    ] as const) {
      go(hash);
      const region = await screen.findByRole('region', { name });
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(within(region).getByRole('table', { name })).toBeTruthy();
    }
  });
});

it('draws the stands and zones on the same basemap as My club: Hunt Hybrid', async () => {
  await signInAt('#/stands');
  const map = await screen.findByRole('application', { name: /^Map of the club/ });
  // The club map's defaults: Hunt Hybrid, the aerial with its overlays and places and
  // boundaries, the club drawn over it.
  const { style } = await groundLoaded();
  const hybrid = buildMapStyle(CLUB_MAP_LAYER_CHOICES, { theme: 'dark' });
  expect(style.layers.slice(0, hybrid.layers.length)).toEqual(hybrid.layers);
  expect(style.layers.slice(hybrid.layers.length).every(isClubLayer)).toBe(true);
  expect(style.layers.some((l) => l.id === 'labels-place')).toBe(true);
  expect(shownCredit(map.closest(slot('map'))!)).toEqual(
    creditOf(CLUB_MAP_LAYER_CHOICES, null, 'full'),
  );
});

it('opens a page on what it last loaded at once, and refreshes it behind (stale-while-revalidate)', async () => {
  // Slow, so the fresh list is read only once it has landed, never the cached one before it.
  const client = fakeClubClient(sampleData(), { slow: true });
  await signInAt('#/stands', undefined, servicesFor(client));
  expect(within(await standsList()).getByText('Big Oak Ladder')).toBeTruthy();
  go('#/roster');
  await screen.findByRole('heading', { level: 1, name: 'Members' });
  // Back on Stands with the club service slow: the last list shows at once, no placeholder.
  let answer!: (stands: Awaited<ReturnType<typeof client.listStands>>) => void;
  const [first, ...rest] = await client.listStands(sampleData().club!.id);
  const loads = vi
    .spyOn(client, 'listStands')
    .mockReturnValue(new Promise((resolve) => (answer = resolve)));
  go('#/stands');
  const shown = await waitFor(standsTable);
  expect(within(shown).getByText('Big Oak Ladder')).toBeTruthy();
  expect(screen.queryByText(LOADING_LABEL)).toBeNull();
  // Said honestly: the list is still loading behind (aria-busy) until the fresh one lands.
  expect(shown.closest(BUSY)).toBeTruthy();
  expect(loads).toHaveBeenCalledTimes(1);
  // The fresh list replaces it when it lands.
  await act(async () => answer([{ ...first!, name: 'Big Oak Double' }, ...rest]));
  expect(within(await standsList()).getByText('Big Oak Double')).toBeTruthy();
});

it('offers Try again when a page cannot load, and loads on the retry', async () => {
  const client = fakeClubClient(sampleData());
  renderApp(undefined, servicesFor(client));
  await signIn();
  // My club's summary loads the stands too: fail only the Stands page's first load.
  await screen.findByRole('list', { name: 'Club summary' });
  const list = vi.spyOn(client, 'listStands').mockRejectedValueOnce(offline());
  go('#/stands');
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(within(await standsList()).getByText('Big Oak Ladder')).toBeTruthy();
  expect(list).toHaveBeenCalledTimes(2);
});
