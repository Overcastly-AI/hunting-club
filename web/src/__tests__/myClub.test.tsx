import {
  APP_FEATURE_LEVEL,
  BASEMAPS,
  DAY_MS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  RESET_CLUB_KEY,
  ZONE_ONLY_RESET_PROMPT,
  zoneOnlyWaitsFor,
  ZONE_ONLY_WAITING_TITLE,
  MAP_TILE_ORIGINS,
  READOUT_LABELS,
  type MapPack,
  type Member,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  chooseBasemap,
  CLUB_MAP_LAYER_CHOICES,
  CLUB_PACK_SOURCE,
  mapPackPath,
  OVERDUE_ALERT_LABEL,
  tileRangeAt,
  tileZoomOf,
} from '@huntclub/shared';
import { DOWNLOAD_PATH } from '@huntclub/shared/app';
import { LAYERS_STORAGE_KEY } from '../map/basemap';
import { MAP_EMPTY, NEEDS_YOU_EMPTY, NO_LINE, OUT_NOW_EMPTY, overdueLine } from '../pages/MyClub';
import { renderSignedIn } from '../testing/app';
import { needsYou } from '../testing/needsYou';
import { atTime } from '../testing/clock';
import { SAMPLE_CLUB_ACRES, sampleData } from '../testing/fakeClubApi';
import { ADD_MENU, ground, openAddMenu } from '../testing/mapPointer';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { nodeGunzip, packArchive, packFetch, tileBytes } from '../testing/packArchive';
import { groundLoaded, liveGround, styleTiles } from '../testing/fakeGround';
import { packProtocol, packSource, packTiles } from '../map/packProtocol';
import { slot } from '../map/slots';
import { creditOf, shownCredit } from '../testing/credit';

const iso = (ms: number) => new Date(ms).toISOString();

/** The conditions strip's cells as "Label value" (in `root`: the card the top pill drops). */
const strip = (root: HTMLElement) =>
  within(within(root).getByRole('list', { name: 'Conditions today' }))
    .getAllByRole('listitem')
    .map((cell) => cell.textContent);

/** The map's stands: buttons on the ground that open each stand's details. */
const stands = ground;
/** What MapLibre draws of the club: the features of its source `id` (clubLayers.ts). */
const clubFeatures = (id: string) =>
  (liveGround()!.style.sources[id]!.data as { features: unknown[] }).features;

describe('My club', () => {
  it('lists what needs the admin, most urgent first, each with the page that deals with it', async () => {
    const data = sampleData();
    const now = Date.now();
    const guest: Member = { ...data.members[2]!, expiresAt: iso(now + 3 * DAY_MS) };
    data.members = [data.members[0]!, data.members[1]!, guest];
    data.subscription = {
      ...data.subscription!,
      status: 'trialing',
      paidThrough: iso(now + 2 * DAY_MS),
    };
    data.invites.push({
      id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d01',
      clubId: data.club!.id,
      token: '0f'.repeat(16),
      role: 'member',
      uses: 0,
      expiresAt: iso(now + 10 * DAY_MS),
      createdAt: iso(now),
      updatedAt: iso(now),
    });
    await renderSignedIn(data);
    expect(await needsYou()).toEqual([
      { text: 'The free trial ends in 2 daysBilling starts then.', to: '#/billing' },
      { text: 'A map pack did not buildUSGS did not answer', to: '#/maps' },
      { text: 'A guest pass ends in 3 daysSam Ortiz', to: '#/roster' },
      { text: '1 invite not used yetNobody has joined with them.', to: '#/roster' },
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'Needs you 4' })).toBeTruthy();
  });

  it('offers an admin the draw tool when there is no property, and that nothing else needs them', async () => {
    const data = sampleData();
    await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
    expect(await needsYou()).toEqual([
      { text: expect.stringMatching(/^Draw your property line/), to: undefined },
    ]);
    const needs = screen.getByRole('heading', { level: 2, name: /^Needs you/ }).closest('section')!;
    const row = within(needs)
      .getByText(/^Draw your property line/)
      .closest('li')!;
    expect(within(row).getByRole('button', { name: 'Draw' })).toBeTruthy();
    // The map goes anywhere, under the club's pill, with no empty plate in the way.
    expect(screen.getByText(NO_LINE)).toBeTruthy();
    await openAddMenu();
    expect(screen.getByRole('menuitem', { name: 'Add property' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: MAP_EMPTY.title })).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it('tells a member the map is empty, with no way to draw', async () => {
    const data = sampleData();
    // The signed-in person is a member; the club's admin is someone else.
    data.members[0] = { ...data.members[0]!, role: 'member' };
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
    const map = (await screen.findByRole('heading', { level: 3, name: MAP_EMPTY.title })).closest(
      slot('empty'),
    )!;
    // The empty map uses the Empty pattern: an icon, a title and one line, on a plate.
    expect(map.querySelector('[data-slot="empty-media"] svg')).toBeTruthy();
    expect(within(map as HTMLElement).getByText(MAP_EMPTY.line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /property line|^Draw$/ })).toBeNull();
    expect(await needsYou()).toEqual([
      { text: expect.stringMatching(/^Draw your property line/), to: 'In the app' },
    ]);
  });

  it('shows nothing to do when nothing needs the admin', async () => {
    const data = sampleData();
    await renderSignedIn({ ...data, mapPacks: data.mapPacks.filter((p) => p.status === 'ready') });
    const empty = await screen.findByRole('heading', { level: 3, name: NEEDS_YOU_EMPTY.title });
    expect(
      empty.closest('[data-slot="empty"]')!.querySelector('[data-slot="empty-media"] svg'),
    ).toBeTruthy();
    expect(screen.getByText(NEEDS_YOU_EMPTY.line)).toBeTruthy();
    expect(await needsYou()).toEqual([]);
  });

  it('reads out sunrise, sunset and the overdue alert time at the property, never shooting hours, and no wind or temperature', async () => {
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    await screen.findByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' });
    // Not on the map until asked for: a tap on the pill drops the card.
    const card = () => document.querySelector<HTMLElement>(slot('conditions'));
    expect(card()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Today at the property/ }));
    // At the sample property on 2026-11-30; the alert is sunset plus the club's grace (30 minutes).
    expect(strip(card()!)).toEqual([
      `${READOUT_LABELS.sunrise}7:01 AM`,
      `${READOUT_LABELS.sunset}4:35 PM`,
      `${OVERDUE_ALERT_LABEL}5:05 PM`,
    ]);
    expect(document.body.textContent).not.toMatch(
      new RegExp(`${READOUT_LABELS.wind}|${READOUT_LABELS.temperature}`),
    );
    // One line in the panel; its details button gives the whole rule.
    const words = overdueLine(30);
    expect(words.line).toBe('Overdue alert at sunset + 30 min.');
    expect(await screen.findByText(words.line)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: words.label }));
    expect(
      within(screen.getByRole('dialog', { name: words.label })).getByText(
        /overdue alert goes to the club .* at sunset plus 30 minutes\./,
      ),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/shooting|first light|last light/i);
  });

  it('says in one line that live positions are in the app, never a blank or made-up Out now list', async () => {
    await renderSignedIn();
    const section = (await screen.findByRole('heading', { level: 2, name: 'Out now' })).closest(
      'section',
    )!;
    const lines = section.querySelectorAll('p');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.textContent).toBe(`${OUT_NOW_EMPTY.line} ${OUT_NOW_EMPTY.link}`);
    expect(
      within(section).getByRole('link', { name: OUT_NOW_EMPTY.link }).getAttribute('href'),
    ).toBe(DOWNLOAD_PATH);
    expect(within(section).queryByRole('listitem')).toBeNull();
  });

  it("draws the club's ready map pack under the plan, read from its own origin", async () => {
    const data = sampleData();
    const pack = data.mapPacks.find(
      (p): p is Extract<MapPack, { status: 'ready' }> => p.status === 'ready',
    )!;
    const fetch = packFetch(pack, packArchive(pack));
    vi.stubGlobal('fetch', fetch);
    try {
      await renderSignedIn(data);
      const map = await screen.findByRole('application', { name: /^Map of Oak Ridge Hunt Club/ });
      // The pack is topo: it is drawn right above the base of its own basemap only.
      await groundLoaded();
      expect(liveGround()!.style.sources[CLUB_PACK_SOURCE]).toBeUndefined();
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
      const style = liveGround()!.style;
      expect(style.sources[CLUB_PACK_SOURCE]).toEqual(packSource(pack));
      expect(style.layers.findIndex((l) => l.id === CLUB_PACK_SOURCE)).toBeLessThan(
        style.layers.findIndex((l) => l.id === 'hillshade'),
      );
      expect(shownCredit(map.closest(slot('map'))!)).toEqual(
        creditOf(chooseBasemap(CLUB_MAP_LAYER_CHOICES, 'topo'), BASEMAPS.topo, 'full'),
      );
      // MapLibre reads its tiles through our protocol, from the admin's own origin only.
      const range = tileRangeAt(pack.bounds, tileZoomOf(pack.maxZoom));
      const tile = packProtocol({ gunzip: nodeGunzip });
      const [template] = packTiles(mapPackPath(pack));
      const url = template!
        .replace('{z}', `${range.z}`)
        .replace('{x}', `${range.minX}`)
        .replace('{y}', `${range.minY}`);
      // The deepest tile the pack's record names is in its archive.
      expect(new TextDecoder().decode(await tileBytes(tile, url))).toBe(
        `tile ${range.z}/${range.minX}/${range.minY}`,
      );
      expect(fetch.mock.calls.length).toBeGreaterThan(0);
      for (const [url] of fetch.mock.calls) expect(url).toBe(`/${pack.s3Key}`);
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem(LAYERS_STORAGE_KEY); // the Topo choice is remembered
    }
  });

  it('draws the plan alone when the pack cannot be read (offline)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    try {
      await renderSignedIn();
      const map = await screen.findByRole('application', { name: /^Map of Oak Ridge Hunt Club/ });
      await waitFor(() => expect(stands().querySelectorAll(slot('stand'))).toHaveLength(3));
      // Only the catalog's hosts (the club map's Hybrid), which a browser with no connection
      // cannot reach; MapLibre leaves its ground under the plan where they do not load.
      const style = (await groundLoaded()).style;
      for (const tiles of Object.values(styleTiles(style)))
        for (const url of tiles)
          expect(MAP_TILE_ORIGINS).toContain(
            new URL(url.replace(/^pmtiles:\/\//, '').replace(/[{}]/g, '')).origin,
          );
      expect(clubFeatures(CLUB_LAYER_IDS.line)).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws the property, zones and stands, and names the club and what it holds', async () => {
    await renderSignedIn();
    const map = await screen.findByRole('application', { name: /^Map of Oak Ridge Hunt Club/ });
    await waitFor(() =>
      expect(map.getAttribute('aria-label')).toBe(
        'Map of Oak Ridge Hunt Club: 1 property, 2 zones and 3 stands. Arrow keys move the map; plus and minus zoom in and out.',
      ),
    );
    // Stands open their details, so they are buttons MapLibre pins on the ground; it draws the
    // zones and the property line.
    await waitFor(() =>
      expect(stands().querySelectorAll(`${slot('stand')}[role="button"]`)).toHaveLength(3),
    );
    expect(clubFeatures(CLUB_LAYER_IDS.zones)).toHaveLength(2);
    expect(clubFeatures(CLUB_LAYER_IDS.line)).toHaveLength(1);
    expect(screen.getByText(`${SAMPLE_CLUB_ACRES}, 3 stands, 2 zones`)).toBeTruthy();
    // No positions: nobody's location reaches the club service.
    // Everything pinned on the map is a stand, or a zone's or a property's name.
    for (const marker of map.querySelectorAll(slot('groundMarker')))
      expect(marker.querySelector(`${slot('stand')}, ${slot('zoneLabel')}`)).toBeTruthy();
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
    await renderSignedIn(data);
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
    await renderSignedIn(data);
    fireEvent.click(await zoneChoice());
    const words = await screen.findByText(zoneOnlyWaitsFor(['Ruth Keller', 'Sam Ortiz'], true));
    expect(words.textContent).toMatch(/Waiting for you, Ruth Keller and Sam Ortiz:/);
    expect(words.textContent).not.toContain(me.displayName);
  });

  it('an admin sets Zone only once every member is up to date', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data);
    fireEvent.click(await zoneChoice());
    await waitFor(() => expect(data.club?.locationPolicy).toBe('zone'));
    await waitFor(async () =>
      expect((await zoneChoice()).getAttribute('aria-checked')).toBe('true'),
    );
  });

  it('recommends resetting the club key after the switch; Not now keeps the key', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data);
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
    await renderSignedIn(data);
    fireEvent.click(await zoneChoice());
    const prompt = await screen.findByRole('alertdialog', { name: ZONE_ONLY_RESET_PROMPT.title });
    fireEvent.click(within(prompt).getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.reset }));
    await waitFor(() => expect(data.keyVersion).toBe(2));
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('a member reads the policy and cannot change it', async () => {
    const data = sampleData();
    data.members[0] = { ...data.members[0]!, role: 'member' };
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data);
    expect(await screen.findByText(new RegExp(LOCATION_POLICY_SET_BY_ADMIN))).toBeTruthy();
    expect(
      screen.queryByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    ).toBeNull();
    // Nor is the club key theirs to reset.
    expect(screen.queryByRole('button', { name: RESET_CLUB_KEY.action })).toBeNull();
  });
});

describe('Reset club key', () => {
  const openReset = async () => {
    fireEvent.click(await screen.findByRole('button', { name: RESET_CLUB_KEY.action }));
    return screen.findByRole('alertdialog', { name: RESET_CLUB_KEY.title });
  };

  it('says plainly what a reset means before it resets, and Keep the key changes nothing', async () => {
    const data = sampleData();
    await renderSignedIn(data);
    const dialog = await openReset();
    for (const effect of RESET_CLUB_KEY.effects)
      expect(within(dialog).getByText(effect)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.keyVersion ?? 1).toBe(1);
  });

  it('resets the key on confirm and says to show members the new code', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data);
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
    const { client } = await renderSignedIn(data);
    vi.spyOn(client, 'resetClubKey').mockRejectedValue(new Error('offline'));
    const dialog = await openReset();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(RESET_CLUB_KEY.failed);
    expect(screen.getByRole('alertdialog', { name: RESET_CLUB_KEY.title })).toBeTruthy();
  });
});
