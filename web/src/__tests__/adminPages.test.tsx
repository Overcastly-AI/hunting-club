// The admin pages rebuilt on 2026-11-29 (UI Director) and from UAT 2026-11-28: Stands and zones
// as a list beside a full map, with rows and markers linked; map packs that update themselves;
// Harvests by season preset; and the plan's price and cycle on Billing.
import {
  FIX_THIS_ZONE,
  zoneProblemWords,
  ZONE_NAME_LABEL,
  CLUB_PRICING,
  DATE_PROBLEMS,
  DAY_MS,
  defaultSeason,
  localDay,
  seasonName,
  seasonOf,
  SEASON_BOUNDS,
  STAND_STATUS_LABELS,
  type MapPack,
  type Subscription,
} from '@huntclub/shared';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { planLabel } from '../billingStatus';
import { POLL, pollDelay, usePollWhile, useRefreshOnFocus } from '../components/usePolling';
import { TIME_ZONE } from '../format';
import { SUBSCRIPTION_STRIP } from '../pages/Billing';
import {
  hotPlaces,
  NO_LINKS,
  placeLinks,
  type PlaceLinkAction,
  type PlaceLinks,
} from '../pages/placeLinks';
import {
  CUSTOM_RANGE,
  EXPORT_CSV,
  EXPORT_UNAVAILABLE,
  NO_HARVESTS,
  NO_RANGE,
  rangeLabel,
  REFRESH,
  SEASON_DATES,
} from '../pages/harvestsCopy';
import { renderSignedIn } from '../testing/app';
import { steadyFrames } from '../testing/steady';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import { continueLoadingRun, Loading } from '../components/Loading';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { liveGround } from '../testing/fakeGround';
import { asMember, sampleData } from '../testing/fakeClubApi';
import { pressMenuTrigger } from '../testing/shell';
import { buildButton, packList, startBuild } from '../testing/mapPacks';
import { statCells } from '../testing/stats';
import { tableRows } from '../testing/tables';
import { slot } from '../map/slots';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const BIG_OAK = { kind: 'stand' as const, id: 'big-oak' };
const FIELD = { kind: 'stand' as const, id: 'field' };
const NORTH = { kind: 'zone' as const, id: 'north-40' };

/** The links after `actions`, from none. */
const run = (...actions: PlaceLinkAction[]) => actions.reduce<PlaceLinks>(placeLinks, NO_LINKS);

describe('linking rows and markers (placeLinks)', () => {
  it('selecting a row selects its marker, centres the map on it and keeps the row in view', () => {
    const state = run({ type: 'select', ref: BIG_OAK, from: 'list' });
    expect(state.selected).toEqual(BIG_OAK);
    expect(state.focus).toMatchObject({ ref: BIG_OAK, centre: true });
    // A row tapped half under a sticky map band scrolls clear of it.
    expect(state.reveal?.ref).toEqual(BIG_OAK);
    expect(hotPlaces(state)).toEqual({ stand: 'big-oak', zone: null });
  });

  it('selecting the same row again clears it; selecting another moves the focus', () => {
    expect(run(...twice({ type: 'select', ref: BIG_OAK, from: 'list' })).selected).toBeNull();
    const moved = run(
      { type: 'select', ref: BIG_OAK, from: 'list' },
      { type: 'select', ref: FIELD, from: 'list' },
    );
    expect(moved.selected).toEqual(FIELD);
    expect(moved.focus?.ref).toEqual(FIELD);
  });

  it('every request to centre is new, so the same row centres again after the map moved', () => {
    const a = run({ type: 'select', ref: BIG_OAK, from: 'list' });
    const b = placeLinks(placeLinks(a, { type: 'select', ref: BIG_OAK, from: 'list' }), {
      type: 'select',
      ref: BIG_OAK,
      from: 'list',
    });
    expect(b.focus!.seq).toBeGreaterThan(a.focus!.seq);
  });
});

describe('linking rows and markers on hover (placeLinks)', () => {
  it('hovering a row highlights its marker, and brings it into view only when it is off the map', () => {
    const state = run(
      { type: 'select', ref: BIG_OAK, from: 'list' },
      { type: 'hover', ref: FIELD, from: 'list' },
    );
    expect(hotPlaces(state)).toEqual({ stand: 'field', zone: null });
    expect(state.focus).toMatchObject({ ref: FIELD, centre: false });
    // Leaving the row: the selection is what shows again, and the map stays put.
    const left = placeLinks(state, { type: 'hover', ref: null, from: 'list' });
    expect(hotPlaces(left)).toEqual({ stand: 'big-oak', zone: null });
    expect(left.focus).toBe(state.focus);
  });

  it('a marker picked or hovered on the map highlights its row; picking scrolls the row into view', () => {
    const hovered = run({ type: 'hover', ref: NORTH, from: 'map' });
    expect(hotPlaces(hovered)).toEqual({ stand: null, zone: 'north-40' });
    expect(hovered.focus).toBeNull(); // the map never moves under the pointer
    const picked = placeLinks(hovered, { type: 'select', ref: BIG_OAK, from: 'map' });
    expect(picked.selected).toEqual(BIG_OAK);
    expect(picked.reveal?.ref).toEqual(BIG_OAK);
    expect(picked.focus).toBeNull();
    // A second tap on the same marker keeps it selected (the map has no toggle).
    expect(placeLinks(picked, { type: 'select', ref: BIG_OAK, from: 'map' }).selected).toEqual(
      BIG_OAK,
    );
  });
});

function twice(action: PlaceLinkAction): PlaceLinkAction[] {
  return [action, action];
}

describe('polling while a map pack builds', () => {
  it('backs off from the first delay, doubling, up to the cap', () => {
    expect(pollDelay(0)).toBe(POLL.firstMs);
    expect(pollDelay(1)).toBe(POLL.firstMs * 2);
    expect(pollDelay(2)).toBe(POLL.firstMs * 4);
    expect(pollDelay(50)).toBe(POLL.maxMs);
  });

  it('refreshes on that schedule only while active, and not while the tab is hidden', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    const { rerender } = renderHook(({ on }) => usePollWhile(on, refresh), {
      initialProps: { on: true },
    });
    vi.advanceTimersByTime(pollDelay(0) - 1);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(pollDelay(1));
    expect(refresh).toHaveBeenCalledTimes(2);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(pollDelay(2));
    expect(refresh).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
    rerender({ on: false });
    vi.advanceTimersByTime(POLL.maxMs * 4);
    expect(refresh).toHaveBeenCalledTimes(2);
    // Starting again starts the schedule over.
    rerender({ on: true });
    vi.advanceTimersByTime(pollDelay(0));
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('calls the latest refresh without starting its schedule or listeners over', () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ refresh }) => {
        usePollWhile(true, refresh);
        useRefreshOnFocus(refresh);
      },
      { initialProps: { refresh: first } },
    );
    vi.advanceTimersByTime(pollDelay(0));
    expect(first).toHaveBeenCalledTimes(1);
    // A new function each render (as callers pass) keeps the schedule where it was.
    rerender({ refresh: second });
    vi.advanceTimersByTime(pollDelay(1) - 1);
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(second).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(second).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('refreshes once when the tab comes back into focus', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    renderHook(() => useRefreshOnFocus(refresh));
    // The browser sends both on return: one refresh.
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(POLL.focusGapMs);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe('map packs update themselves', () => {
  it('shows a build Ready without a reload, and keeps Build map pack off until it is done', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, '#/maps');
    const build = () => ({ disabled: buildButton().disabled });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await startBuild();
    // Off once the build starts, before the list shows the new pack: no second build.
    await vi.waitFor(() => expect(build().disabled).toBe(true));
    await screen.findByText('Being built');
    expect(build().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    // The cloud finishes the build; the next poll shows it.
    const pack = data.mapPacks.find((p) => p.status === 'building')!;
    Object.assign(pack, {
      status: 'ready',
      sizeBytes: 3 * 1024 * 1024,
      builtAt: pack.createdAt,
    } satisfies Partial<MapPack>);
    const lists = vi.mocked(client.listMapPacks);
    await act(() => vi.advanceTimersByTimeAsync(pollDelay(0)));
    await vi.waitFor(() => expect(screen.queryByText('Being built')).toBeNull());
    expect(build().disabled).toBe(false);
    expect(screen.queryByText(/A map pack is being built/)).toBeNull();
    // Nothing building: no more polls.
    const calls = lists.mock?.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(POLL.maxMs * 3));
    expect(lists.mock?.calls.length).toBe(calls);
  });

  it('checks again when the tab gets focus', async () => {
    const { client } = await renderSignedIn(sampleData(), '#/maps');
    await packList();
    const lists = vi.spyOn(client, 'listMapPacks');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await vi.waitFor(() => expect(lists).toHaveBeenCalledTimes(1));
  });
});

describe('Harvests by season', () => {
  const today = localDay(new Date().toISOString(), TIME_ZONE);
  const current = Number(defaultSeason(today).from.slice(0, 4));
  const seasonField = () => screen.findByLabelText<HTMLSelectElement>('Season');

  it('opens on the season under way, offers earlier ones and a custom range', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    const select = await seasonField();
    expect(select.value).toBe(String(current));
    const options = [...select.options].map((o) => o.textContent);
    expect(options[0]).toBe(seasonName(current));
    expect(options).toContain(seasonName(current - 1));
    expect(options.at(-1)).toBe(CUSTOM_RANGE.label);
    // The season's dates on the range trigger; their fields only once it is opened.
    expect(screen.queryByLabelText('Season starts')).toBeNull();
    expect(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }).textContent).toBe(
      `${SEASON_DATES}: ${rangeLabel(seasonOf(current))}`,
    );
  });

  it('names a range in short tabular dates, with the years only across a new year', () => {
    expect(rangeLabel({ from: '2026-11-01', to: '2026-12-03' })).toBe('Nov 1 to Dec 3');
    expect(rangeLabel({ from: '2026-09-01', to: '2027-01-31' })).toBe(
      'Sep 1, 2026 to Jan 31, 2027',
    );
    expect(rangeLabel({ from: '', to: '2026-12-03' })).toBe(NO_RANGE);
  });

  it('opens the dates in a Popover; changing one makes the range custom', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    await seasonField();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }));
    const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
    expect(start.value).toBe(seasonOf(current).from);
    fireEvent.change(start, { target: { value: `${current}-11-01` } });
    expect((await seasonField()).value).toBe(CUSTOM_RANGE.value);
    expect(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }).textContent).toBe(
      `${SEASON_DATES}: ${rangeLabel({ from: `${current}-11-01`, to: seasonOf(current).to })}`,
    );
  });

  it('refreshes the harvests from the toolbar and says when they were loaded', async () => {
    const { client } = await renderSignedIn(sampleData(), '#/harvests');
    await vi.waitFor(async () =>
      expect((await statCells('Season at a glance')).length).toBeGreaterThan(0),
    );
    expect(screen.getByText('Updated just now')).toBeTruthy();
    const loads = vi.spyOn(client, 'listHarvests');
    fireEvent.click(screen.getByRole('button', { name: REFRESH }));
    await vi.waitFor(() => expect(loads).toHaveBeenCalledTimes(1));
  });

  it('loads the season picked, and offers Export CSV only once there is data', async () => {
    const { client } = await renderSignedIn(sampleData(), '#/harvests');
    const loads = vi.spyOn(client, 'listHarvests');
    fireEvent.change(await seasonField(), { target: { value: String(current - 2) } });
    expect(await screen.findByText(NO_HARVESTS.title)).toBeTruthy();
    // Still in the header (it keeps its shape), but disabled, and it says why.
    const unavailable = screen.getByRole<HTMLButtonElement>('button', { name: EXPORT_CSV });
    expect(unavailable.disabled).toBe(true);
    expect(unavailable.getAttribute('aria-describedby')).toBeTruthy();
    expect(
      document.getElementById(unavailable.getAttribute('aria-describedby')!)!.textContent,
    ).toBe(EXPORT_UNAVAILABLE.none);
    expect(loads).toHaveBeenCalledTimes(1);
    fireEvent.change(await seasonField(), { target: { value: '2026' } });
    await vi.waitFor(async () =>
      expect((await statCells('Season at a glance'))[0]).toMatch(/^Total5/),
    );
    const available = screen.getByRole<HTMLButtonElement>('button', { name: EXPORT_CSV });
    expect(available.disabled).toBe(false);
    expect(available.hasAttribute('aria-describedby')).toBe(false);
    expect(loads).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/September 1, 2026 to/)).toBeNull();
  });

  it('a custom range starts from the season shown, and its dates are the admin’s', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await seasonField(), { target: { value: CUSTOM_RANGE.value } });
    const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
    expect(start.value).toBe(seasonOf(current).from);
    fireEvent.change(screen.getByLabelText('Season ends'), { target: { value: '2000-01-01' } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/on or after its start/);
  });

  it('a custom range stays within the shared season bounds (min, max and its words)', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await seasonField(), { target: { value: CUSTOM_RANGE.value } });
    const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
    expect([start.min, start.max]).toEqual([SEASON_BOUNDS.earliest, SEASON_BOUNDS.latest]);
    fireEvent.change(start, { target: { value: '2001-01-01' } });
    expect((await screen.findByRole('alert')).textContent).toBe(DATE_PROBLEMS.seasonRange);
  });
});

describe("the plan's price and cycle (planLabel)", () => {
  const sub = (over: Partial<Subscription>): Subscription => ({
    ...sampleData().subscription!,
    ...over,
  });
  const plans = sampleData().plans;

  const { year, month } = CLUB_PRICING.intervals;

  it('names the plan, with its price and cycle from CLUB_PRICING', () => {
    expect(planLabel(sub({ interval: 'month' }), plans)).toEqual({
      value: 'Club',
      prices: [{ amount: month.amount, per: 'month' }],
    });
    expect(planLabel(sub({ interval: 'year' }), plans).prices).toEqual([
      { amount: year.amount, per: 'year' },
    ]);
  });

  it('shows both prices, the default first, while the cycle is not known', () => {
    const { interval: _none, ...rest } = sub({});
    expect(planLabel(rest as Subscription, plans)).toMatchObject({
      value: 'Club',
      prices: [
        { amount: year.amount, per: 'year' },
        { amount: month.amount, per: 'month' },
      ],
    });
  });

  it('shows it in the Billing strip', async () => {
    const data = sampleData();
    await renderSignedIn(
      {
        ...data,
        subscription: sub({
          status: 'trialing',
          interval: 'month',
          paidThrough: new Date(Date.now() + 10 * DAY_MS).toISOString(),
        }),
      },
      '#/billing',
    );
    const cells = await statCells(SUBSCRIPTION_STRIP);
    expect(cells).toContain(`PlanClub${CLUB_PRICING.intervals.month.amount} / month`);
    // The free trial is said under Status, in the line the card holds in every state.
    expect(cells[0]).toBe(`StatusTrialOn the ${CLUB_PRICING.trialDays}-day free trial`);
  });
});

describe('Stands and zones: tables beside the map', () => {
  const table = (name: 'Stands' | 'Zones') => screen.getByRole('table', { name });
  const standRow = (name: string) =>
    within(table('Stands')).getByRole('button', { name: `Edit ${name}` });
  const rowSelected = (name: string) =>
    standRow(name).closest('tr')!.getAttribute('data-state') === 'selected';
  /** A row's Actions, Show on the map. */
  const showOnMap = async (name: string) => {
    pressMenuTrigger(screen.getByRole('button', { name: `Actions for ${name}` }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Show on the map' }));
  };
  const marker = (name: string) =>
    document.querySelector(`${slot('stand')}[role="button"][aria-label^="${name},"]`)!;

  it('lists each stand once with its type, zone and status, and each zone with the stands in it', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(tableRows(table('Stands'))).toEqual([
      ['Big Oak Ladder', 'Ladder stand', 'North 40', STAND_STATUS_LABELS.open, ''],
      ['Creek Stand', 'Tree stand', 'Creek Bottom', STAND_STATUS_LABELS.open, ''],
      ['Field Blind', 'Ground blind', 'North 40', STAND_STATUS_LABELS.closed, ''],
    ]);
    const zones = tableRows(table('Zones'));
    // The UAT wording (2026-11-28): stands are assigned to a zone, from one shared helper.
    expect(zones.map((r) => r.slice(0, 2))).toEqual([
      ['Creek Bottom', '1 stand in it'],
      ['North 40', '2 stands in it'],
    ]);
    // The size with its unit, from the shared formatter (a stacked row reads "… · 3 acres").
    for (const row of zones) expect(row[2]).toMatch(/^\d[\d,]* acres?$/);
  });

  // UI review 2026-12-09, round 4: the placeholder's bare tables stood above the page's cards.
  // The browser measures the tops (shoot.ts, first-paint); here the placeholder is held to the
  // page's own cards: the same frames down to the tables, and each table's columns.
  it("draws an admin's cards as its placeholder does: their frames, actions' places and columns", async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    const skip =
      '[data-slot="card-title"] *, [data-slot="card-action"] *, [data-slot="data-table"] *';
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
    [
      'an admin of a club with no stands or zones',
      'admin',
      (d) => ((d.stands = []), (d.zones = [])),
    ],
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
    const skip =
      '[data-slot="card-title"] *, [data-slot="card-action"] *, [data-slot="data-table"] *';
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

  it('draws the names on the map the way My club does, and the map pans and zooms', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(screen.getByRole('button', { name: 'Layers' })).toBeTruthy();
    // Every stand a button on the map, and the zone names that show (placeMapLabels) too.
    const named = (selector: string) =>
      [...document.querySelectorAll(selector)].map(
        (g) => g.getAttribute('aria-label')!.split(',')[0],
      );
    expect(named(slot('stand')).sort()).toEqual(['Big Oak Ladder', 'Creek Stand', 'Field Blind']);
    expect(named(slot('zoneButton')).length).toBeGreaterThan(0);
  });

  it("opens an admin's row in its editor on My club (A06), not just a selection", async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    fireEvent.click(within(table('Stands')).getByRole('button', { name: 'Edit Creek Stand' }));
    expect(await screen.findByRole('textbox', { name: 'Stand name' })).toBeTruthy();
    expect(window.location.hash).toBe('#/club');
  });

  it('links a row and its marker both ways', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    // Hover a row: its marker lights up and its name shows.
    fireEvent.pointerEnter(standRow('Creek Stand'));
    expect(marker('Creek Stand').hasAttribute('data-hot')).toBe(true);
    expect(marker('Creek Stand').querySelector(slot('standLabel'))?.textContent).toBe(
      'Creek Stand',
    );
    fireEvent.pointerLeave(standRow('Creek Stand'));
    expect(marker('Creek Stand').hasAttribute('data-hot')).toBe(false);
    // Show a row on the map (its Actions; the row's name opens its editor): its marker is the
    // selected one.
    await showOnMap('Field Blind');
    expect(rowSelected('Field Blind')).toBe(true);
    expect(marker('Field Blind').hasAttribute('data-selected')).toBe(true);
    // Pick a marker on the map: its row is selected and scrolled into view.
    // The whole row comes into view (its name, second line and status), not just the name.
    const scroll = vi.fn();
    standRow('Big Oak Ladder').closest('tr')!.scrollIntoView = scroll;
    fireEvent.click(marker('Big Oak Ladder'));
    expect(rowSelected('Big Oak Ladder')).toBe(true);
    expect(rowSelected('Field Blind')).toBe(false);
    expect(scroll).toHaveBeenCalled();
    // Hover a marker: its row lights up.
    fireEvent.pointerEnter(marker('Creek Stand'));
    expect(standRow('Creek Stand').closest('tr')!.hasAttribute('data-hot')).toBe(true);
  });

  it('links a zone row to its outline on the map', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    const row = within(await screen.findByRole('table', { name: 'Zones' })).getByRole('button', {
      name: 'Edit North 40',
    });
    // MapLibre draws it lit up (clubLayers.ts), and the ground says where.
    const hot = () => liveGround()!.style.sources[CLUB_LAYER_IDS.hotZone];
    const box = () => document.querySelector(slot('ground'))!.getAttribute('data-hot-zone');
    fireEvent.pointerEnter(row);
    expect((hot()!.data as { features: unknown[] }).features).toHaveLength(1);
    expect(box()).toBeTruthy();
    fireEvent.pointerLeave(row);
    expect(hot()).toBeUndefined();
    expect(box()).toBeNull();
  });

  it("puts an old zone's Fix this zone under its name, wrapping, with its Actions held in view", async () => {
    // UI review 2026-12-08: the reason, unwrapped in a column of its own, made the page 756 px
    // wide on a 390 phone and pushed Actions off the desktop table.
    const data = sampleData();
    const north = data.zones.find((z) => z.name === 'North 40')!;
    data.zones = [
      ...data.zones,
      { ...north, id: crypto.randomUUID(), meshId: 99, name: 'Old Lease' },
    ];
    await renderSignedIn(data, '#/stands');
    const zones = await screen.findByRole('table', { name: 'Zones' });
    const words = within(zones).getByText(
      zoneProblemWords({ problem: 'overlapsZone', name: 'Old Lease' }),
    );
    const nameCell = within(zones).getByRole('button', { name: 'Edit North 40' }).closest('td')!;
    expect(nameCell.contains(words)).toBe(true);
    expect(within(nameCell).getByText(FIX_THIS_ZONE)).toBeTruthy();
    const wrapping = words.closest('[class*="overflow-wrap:anywhere"]')!;
    expect(wrapping.className).toMatch(/whitespace-normal/);
    // The row's actions are pinned to the table's right edge while it scrolls sideways.
    const actions = within(zones)
      .getByRole('button', { name: 'Actions for North 40' })
      .closest('td')!;
    expect(actions.className).toMatch(/sticky/);
    expect(actions.className).toMatch(/right-0/);
  });

  it('showing a zone row on the map fits the map to the zone', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    const row = within(await screen.findByRole('table', { name: 'Zones' })).getByRole('button', {
      name: 'Edit Creek Bottom',
    });
    // The lit-up outline's width on the map, px (where MapLibre draws it, as the ground says).
    const width = () => {
      const [left, , right] = document
        .querySelector(slot('ground'))!
        .getAttribute('data-hot-zone')!
        .split(' ')
        .map(Number);
      return right! - left!;
    };
    fireEvent.pointerEnter(row);
    const before = width();
    await showOnMap('Creek Bottom');
    expect(width()).toBeGreaterThan(before * 1.5);
  });
});

describe('Stands and zones send an admin to My club to edit', () => {
  it('opens the stand editor from Add stand, and the zone editor from Draw zone', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    fireEvent.click(await screen.findByRole('button', { name: 'Add stand' }));
    expect(await screen.findByRole('textbox', { name: 'Stand name' })).toBeTruthy();
    expect(window.location.hash).toBe('#/club');
    act(() => {
      window.location.hash = '#/stands';
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Draw zone' }));
    expect(await screen.findByRole('textbox', { name: ZONE_NAME_LABEL })).toBeTruthy();
  });

  it('offers a member no Add stand or Draw zone', async () => {
    const data = sampleData();
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(screen.queryByRole('button', { name: 'Add stand' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw zone' })).toBeNull();
  });
});
