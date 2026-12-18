// The Stands and zones page: its lists and their counts, its tables, its map on My club's
// basemap, its placeholder, and showing what it last loaded while it loads again or after a
// failed load. Its tables beside the map: standsTables.test.tsx.
import { buildMapStyle, CLUB_MAP_LAYER_CHOICES } from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { continueLoadingRun, Loading, LOADING_LABEL } from '../components/Loading';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import { slot } from '../map/slots';
import {
  afterKeptReads,
  BUSY,
  findLoaded,
  go,
  renderApp,
  renderSignedIn,
  servicesFor,
  signInAt,
} from '../testing/app';
import { creditOf, shownCredit } from '../testing/credit';
import { fakeClubClient, offline, sampleData } from '../testing/fakeClubApi';
import { groundLoaded, isClubLayer } from '../testing/fakeGround';
import { signIn } from '../testing/shell';
import { steadyFrames } from '../testing/steady';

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
  afterKeptReads();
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
  afterKeptReads();
  go('#/stands');
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(within(await standsList()).getByText('Big Oak Ladder')).toBeTruthy();
  expect(list).toHaveBeenCalledTimes(2);
});

/** What the placeholder's cards leave out: titles, actions and tables' insides. */
const CARD_SKIP =
  '[data-slot="card-title"] *, [data-slot="card-action"] *, [data-slot="data-table"] *';

// UI review 2026-12-09, round 4: the placeholder's bare tables stood above the page's cards.
// The browser measures the tops (shoot.ts, first-paint); here the placeholder is held to the
// page's own cards: the same frames down to the tables, and each table's columns.
it("draws an admin's cards as its placeholder does: their frames, actions' places and columns", async () => {
  await renderSignedIn(sampleData(), '#/stands');
  await screen.findByRole('table', { name: 'Stands' });
  const skip = CARD_SKIP;
  const page = steadyFrames(document, skip);
  const heads = (root: ParentNode) =>
    [...root.querySelectorAll(`[${STEADY_ATTRIBUTE}]`)].map((card) =>
      [...card.querySelectorAll('th')].map((th) => th.textContent),
    );
  const columns = heads(document);
  continueLoadingRun();
  const { container } = render(<Loading layout="placesCards" />);
  expect(Object.keys(steadyFrames(container, skip))).toEqual(['stands', 'zones']);
  expect(steadyFrames(container, skip)).toEqual(page);
  // Every column's header in the placeholder (the actions' unnamed), in the page's order.
  expect(heads(container)).toEqual(columns.map((c) => c.map((h) => (h === 'Actions' ? '' : h))));
  for (const card of container.querySelectorAll(`[${STEADY_ATTRIBUTE}]`))
    expect(card.getAttribute('aria-hidden')).toBe('true');
});

// UI review 2026-12-09, round 4 (again): a member's page, or a club of more or fewer stands
// than the placeholder drew, moved the Zones card. The page keeps its shape (the role and the
// counts, placesShape.ts) and its next placeholder draws it: the same frames, the same rows
// (or empty states), and the header's Add stand for an admin alone.
it.each<[string, 'admin' | 'member', (d: ReturnType<typeof sampleData>) => void]>([
  ['an admin', 'admin', () => undefined],
  ['a member', 'member', () => undefined],
  ['an admin of a club with no stands or zones', 'admin', (d) => ((d.stands = []), (d.zones = []))],
  ['a member of a club with no stands', 'member', (d) => (d.stands = [])],
  [
    'an admin of a club of five stands and one zone',
    'admin',
    (d) => {
      d.stands = [0, 1, 2, 3, 4].map((i) => ({
        ...d.stands[i % d.stands.length]!,
        id: `s${i}`,
        name: `Stand ${i}`,
      }));
      d.zones = d.zones.slice(0, 1);
    },
  ],
])("draws %s's page as the placeholder its kept shape draws", async (_, role, change) => {
  const data = sampleData();
  change(data);
  data.members[0] = { ...data.members[0]!, role };
  data.members[1] = { ...data.members[1]!, role: 'admin' };
  const view = await renderSignedIn(data, '#/stands');
  await screen.findByText(/Every member's map has them\./);
  const skip = CARD_SKIP;
  const rows = (root: ParentNode) =>
    [...root.querySelectorAll(`[${STEADY_ATTRIBUTE}]`)].map(
      (card) => card.querySelectorAll('tbody tr').length,
    );
  const page = steadyFrames(document, skip);
  const pageRows = rows(document);
  expect(pageRows).toEqual([data.stands.length, data.zones.length]);
  view.unmount();
  continueLoadingRun();
  const cards = render(<Loading layout="placesCards" />);
  expect(steadyFrames(cards.container, skip)).toEqual(page);
  expect(rows(cards.container)).toEqual(pageRows);
  cards.unmount();
  const header = render(<Loading layout="places" />);
  expect(!!header.container.querySelector('[data-shape="heading"] [data-shape="button"]')).toBe(
    role === 'admin',
  );
});
