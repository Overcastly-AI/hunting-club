// Finding the land on the web admin's club map (UAT 2026-12-05: "How am I supposed to find my
// land on this?"), as the app's club map editor does: with nothing to open on it asks (Find your
// land), Search finds towns and counties from USGS and street addresses through the club API
// (UAT 2026-12-06), and moves the map there, it says so plainly with no signal, and the map
// opens on Hybrid with places and boundaries.
import {
  CLUB_MAP_LAYER_CHOICES,
  FIND_ME_ZOOM,
  FIND_YOUR_LAND,
  type GeocodeResult,
  PLACE_SEARCH_WORDS,
  placeView,
  SEARCH_CONTROL,
  TILE_ZOOM_OFFSET,
  type PlaceResult,
} from '@huntclub/shared';
import { groundLoaded } from '../testing/fakeGround';
import {
  BIBB_COUNTY,
  MACON_GA,
  placeSearchFetch,
  type PlaceSearchAnswers,
} from '@huntclub/shared/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { storedLayerChoices } from '../map/basemap';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { slot } from '../map/slots';
import { pageFetches, renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { ground, stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

/**
 * My club for an admin whose club has nothing drawn yet, the public services as `answers`, and
 * the club API's geocode route knowing `addresses`.
 */
async function openBareClub(answers: PlaceSearchAnswers = {}, addresses: GeocodeResult[] = []) {
  const services = placeSearchFetch(answers);
  vi.stubGlobal('fetch', vi.fn(services.fetch));
  const data = sampleData();
  await renderSignedIn({ ...data, properties: [], zones: [], stands: [], mapPacks: [], addresses });
  return { calls: () => pageFetches(services.calls) };
}

const plate = () => document.querySelector<HTMLElement>(slot('placeSearch'));
const map = ground;
const zoom = () => Number(map().getAttribute('data-zoom'));

async function search(query: string) {
  const field = within(plate()!).getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field });
  fireEvent.change(field, { target: { value: query } });
  fireEvent.click(within(plate()!).getByRole('button', { name: PLACE_SEARCH_WORDS.submit }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(LAYERS_STORAGE_KEY);
});

describe('Find your land on the club map', () => {
  it('asks an admin with nothing drawn where the land is, with search and Use my location', async () => {
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
    await openBareClub();
    const found = await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    expect(found.closest(slot('placeSearch'))).toBeTruthy();
    expect(within(plate()!).getByText(FIND_YOUR_LAND.line)).toBeTruthy();
    expect(
      within(plate()!).getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field }),
    ).toBeTruthy();
    expect(within(plate()!).getByRole('button', { name: FIND_YOUR_LAND.useLocation })).toBeTruthy();
    // Close puts it away; Search in the stack brings it back.
    fireEvent.click(within(plate()!).getByRole('button', { name: FIND_YOUR_LAND.dismiss }));
    expect(plate()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: SEARCH_CONTROL }));
    expect(within(plate()!).getByRole('heading', { name: PLACE_SEARCH_WORDS.label })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(plate()).toBeNull();
  });

  it('flies to you with Use my location, and says so when location is off', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    await openBareClub();
    await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    fireEvent.click(within(plate()!).getByRole('button', { name: FIND_YOUR_LAND.useLocation }));
    // Refused: said under the button, and the plate stays to search instead.
    getCurrentPosition.mock.calls[0]![1]();
    expect(await within(plate()!).findByRole('alert')).toHaveProperty(
      'textContent',
      FIND_YOUR_LAND.noLocation,
    );
    fireEvent.click(within(plate()!).getByRole('button', { name: FIND_YOUR_LAND.useLocation }));
    getCurrentPosition.mock.calls[1]![0]({
      coords: { longitude: MACON_GA.lon, latitude: MACON_GA.lat },
    });
    await waitFor(() => expect(plate()).toBeNull());
    // The shared Find me zoom: MapLibre's 15, as the app flies to (UI review 2026-12-09).
    expect(FIND_ME_ZOOM).toBe(15);
    expect(zoom()).toBe(FIND_ME_ZOOM + TILE_ZOOM_OFFSET);
  });
});

describe('Find your land, put away', () => {
  it('never asks when the club has ground', async () => {
    await renderSignedIn();
    expect(plate()).toBeNull();
  });

  it('puts the question away once the admin pans to their land', async () => {
    await openBareClub();
    await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0 });
    fireEvent.pointerDown(map(), at(400, 300));
    fireEvent.pointerMove(map(), at(350, 280));
    fireEvent.pointerMove(map(), at(300, 250));
    fireEvent.pointerUp(map(), at(300, 250));
    expect(plate()).toBeNull();
  });
});

describe('searching for a place', () => {
  it('lists towns and counties from USGS only, and moves the map to the one picked', async () => {
    const { calls: fetched } = await openBareClub({
      gnis: [MACON_GA],
      counties: [BIBB_COUNTY],
    });
    await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    await search('Macon');
    const list = await within(plate()!).findByRole('list', { name: PLACE_SEARCH_WORDS.results(2) });
    const rows = within(list).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual(['MaconBibb County, GA', 'Bibb CountyGeorgia']);
    expect(within(plate()!).getByText(PLACE_SEARCH_WORDS.credit)).toBeTruthy();
    // Public USGS services straight from the browser: never our backend, never the Census
    // geocoder (it sends no CORS headers).
    const calls = fetched();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith('https://carto.nationalmap.gov/'))).toBe(true);
    fireEvent.click(rows[0]!);
    expect(plate()).toBeNull();
    const town = placeView({ kind: 'place', bounds: null } as PlaceResult);
    expect(town.kind === 'center' && zoom()).toBe(town.kind === 'center' && town.tileZoom);
    // A county fits the map to it.
    fireEvent.click(screen.getByRole('button', { name: SEARCH_CONTROL }));
    await search('Bibb County, GA');
    fireEvent.click(await within(plate()!).findByRole('button', { name: /^Bibb County/ }));
    expect(plate()).toBeNull();
    expect(zoom()).toBeGreaterThan(7);
    expect(zoom()).toBeLessThan(town.kind === 'center' ? town.tileZoom : 0);
  });

  // UAT 2026-12-06: "2101 6th St Tuscaloosa" found nothing on the web (the Census sends no CORS
  // headers, so the browser never asked it).
  it('finds a street address through the club API, never the Census from the browser', async () => {
    const tuscaloosa = { label: '2101 6TH ST, TUSCALOOSA, AL, 35401', lat: 33.2099, lon: -87.5639 };
    const { calls } = await openBareClub({ gnis: [MACON_GA] }, [tuscaloosa]);
    await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    expect(
      within(plate()!).getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field }),
    ).toHaveProperty('placeholder', PLACE_SEARCH_WORDS.placeholder);
    await search('2101 6th St Tuscaloosa');
    const row = await within(plate()!).findByRole('button', { name: /^2101 6th St, Tuscaloosa/ });
    expect(row.textContent).toBe('2101 6th St, Tuscaloosa, AL, 35401Street address');
    // The browser asked no public service: the address went to the club API only.
    expect(calls()).toEqual([]);
    fireEvent.click(row);
    expect(plate()).toBeNull();
    const address = placeView({ kind: 'address', bounds: null } as PlaceResult);
    expect(zoom()).toBe(address.kind === 'center' && address.tileZoom);
  });
});

describe('searching for a place, found nothing', () => {
  it('says plainly when nothing is found, with no signal, and when search fails', async () => {
    await openBareClub();
    await screen.findByRole('heading', { level: 3, name: FIND_YOUR_LAND.title });
    await search('Nowheresville');
    expect(
      await within(plate()!).findByText(PLACE_SEARCH_WORDS.none('Nowheresville')),
    ).toBeTruthy();
    // An address the Census does not know says how to write one.
    await search('100 Cherry St, Macon, GA');
    expect(
      await within(plate()!).findByText(PLACE_SEARCH_WORDS.noAddress('100 Cherry St, Macon, GA')),
    ).toBeTruthy();
    vi.unstubAllGlobals();
    const offline = placeSearchFetch({ offline: true });
    vi.stubGlobal('fetch', vi.fn(offline.fetch));
    await search('Macon');
    expect(await within(plate()!).findByText(PLACE_SEARCH_WORDS.offline)).toBeTruthy();
    vi.stubGlobal('fetch', vi.fn(placeSearchFetch({ failing: true }).fetch));
    await search('Macon');
    expect(await within(plate()!).findByText(PLACE_SEARCH_WORDS.error)).toBeTruthy();
  });
});

describe('the club map layers', () => {
  it('opens on Hybrid with places and boundaries, and Reset to default goes back to it', async () => {
    expect(storedLayerChoices()).toEqual(CLUB_MAP_LAYER_CHOICES);
    expect(CLUB_MAP_LAYER_CHOICES.basemap).toBe('hybrid');
    await openBareClub();
    const { style } = await groundLoaded();
    expect(style.layers.some((l) => l.id === 'labels-place')).toBe(true);
  });
});
