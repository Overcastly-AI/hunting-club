// The shared search plate state (@huntclub/shared/usePlaceSearch), under real React. Kept with
// the other shared hooks' tests (useLatest): the web's Vitest has the DOM React needs.
import { PLACE_SEARCH_WORDS, type PlaceSearchOptions } from '@huntclub/shared';
import { usePlaceSearch } from '@huntclub/shared/usePlaceSearch';
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';

type Geocode = NonNullable<PlaceSearchOptions['geocode']>;
type Found = Awaited<ReturnType<Geocode>>;

const ADDRESS = '12 Pine Ridge Rd, Macon, GA';
const POINT = '32.84, -83.63';
const FOUND: Found = [{ label: '12 PINE RIDGE RD, MACON, GA, 31201', lat: 32.8, lon: -83.6 }];

/** A street address lookup that answers only when the test says so. */
function heldGeocode() {
  const answers: ((found: Found) => void)[] = [];
  const geocode = vi.fn<Geocode>(() => new Promise<Found>((resolve) => answers.push(resolve)));
  /** Answers the `index`th lookup asked, and lets React settle. */
  const answer = (index: number, found: Found) =>
    act(async () => {
      answers[index]?.(found);
      await Promise.resolve();
    });
  return { geocode, answer };
}

function renderSearch(geocode: Geocode) {
  return renderHook(() => usePlaceSearch({ surface: 'web', geocode }, null));
}

type Rendered = { current: ReturnType<typeof usePlaceSearch> };

/** Types `query` and searches for it, waiting for the answer. */
async function search(result: Rendered, query: string) {
  act(() => result.current.setQuery(query));
  await act(() => result.current.run());
}

/** Types `query` and starts a search for it, without waiting for the answer. */
async function start(result: Rendered, query: string) {
  act(() => result.current.setQuery(query));
  await act(async () => {
    void result.current.run();
    await Promise.resolve();
  });
}

describe('usePlaceSearch', () => {
  it('asks nothing for a blank query', async () => {
    const { geocode } = heldGeocode();
    const { result } = renderSearch(geocode);
    await search(result, '   ');
    expect(geocode).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
    expect(result.current.results).toEqual([]);
    expect(result.current.message).toBeNull();
  });

  it('is busy until the answer comes, then shows what it found', async () => {
    const held = heldGeocode();
    const { result } = renderSearch(held.geocode);
    await start(result, ADDRESS);
    expect(result.current.busy).toBe(true);
    expect(result.current.results).toEqual([]);
    await held.answer(0, FOUND);
    expect(result.current.busy).toBe(false);
    expect(result.current.results.map((r) => r.name)).toEqual([
      '12 Pine Ridge Rd, Macon, GA, 31201',
    ]);
    expect(result.current.message).toBeNull();
  });

  it('never lets a slow earlier answer replace the newest one', async () => {
    const held = heldGeocode();
    const { result } = renderSearch(held.geocode);
    await start(result, ADDRESS);
    await search(result, POINT);
    expect(result.current.busy).toBe(false);
    const newest = result.current.results;
    expect(newest).toHaveLength(1);
    await held.answer(0, FOUND);
    expect(result.current.results).toBe(newest);
    expect(result.current.busy).toBe(false);
  });

  it('clears the places found when the next search finds none', async () => {
    const held = heldGeocode();
    const { result } = renderSearch(held.geocode);
    await search(result, POINT);
    expect(result.current.results).toHaveLength(1);
    await start(result, ADDRESS);
    await held.answer(0, []);
    expect(result.current.results).toEqual([]);
    expect(result.current.message).toBe(PLACE_SEARCH_WORDS.noAddress(ADDRESS));
  });
});
