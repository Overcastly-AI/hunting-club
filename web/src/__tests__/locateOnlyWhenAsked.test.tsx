// The admin's own location (Find me, Use my location): asked for only on a tap, only while the
// tab is in view, never watched, never sent and never logged. The web side of the app's rule
// (app/src/radio/positionFixes.ts: the phone's location only while on screen); the web admin
// has no check-in.
import { act, fireEvent, renderHook, screen, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { stubPointerEvents } from '../testing/mapPointer';
import { setTabHidden, showTab } from '../testing/tab';
import { useLocate } from '../map/useLocate';
import { slot } from '../map/slots';

stubPointerEvents();

const HERE = { longitude: -89.98765, latitude: 40.04321, accuracy: 25 };

/** A browser that can locate, whose answers each test gives by hand. */
function stubGeolocation() {
  const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn() };
  vi.stubGlobal('navigator', { ...navigator, geolocation });
  return geolocation;
}

type Geolocation = ReturnType<typeof stubGeolocation>;
const answer = (geolocation: Geolocation) =>
  act(() => {
    geolocation.getCurrentPosition.mock.calls.at(-1)![0]({ coords: HERE });
  });
const refuse = (geolocation: Geolocation) =>
  act(() => {
    geolocation.getCurrentPosition.mock.calls.at(-1)![1]({ code: 1 });
  });

/** Find me's hook on that browser, its found fixes recorded in `onLocate`. */
function renderLocate() {
  const geolocation = stubGeolocation();
  const onLocate = vi.fn();
  return { geolocation, onLocate, ...renderHook(() => useLocate(onLocate)) };
}

afterEach(() => vi.unstubAllGlobals());

it('opens the map without asking, asks once per Find me, and never sends or logs the fix', async () => {
  const geolocation = stubGeolocation();
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
    vi.spyOn(console, level),
  );
  await renderSignedIn();
  expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  const findMe = within(screen.getByRole('group', { name: 'Map controls' })).getByRole('button', {
    name: 'Find me',
  });
  fireEvent.click(findMe);
  expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
  answer(geolocation);
  expect(document.querySelector(slot('you'))).not.toBeNull();
  expect(geolocation.watchPosition).not.toHaveBeenCalled();
  const seen = JSON.stringify([fetchSpy.mock.calls, ...logs.map((spy) => spy.mock.calls)]);
  expect(seen).not.toContain(String(HERE.latitude));
  expect(seen).not.toContain(String(HERE.longitude));
});

describe('a request still out', () => {
  it('is dropped when the tab is hidden: no fix, no note, and Find me is ready again', () => {
    const { geolocation, onLocate, result } = renderLocate();
    act(() => result.current.locate());
    expect(result.current.locating).toBe('busy');
    act(() => showTab(true));
    expect(result.current.locating).toBe('idle');
    answer(geolocation);
    refuse(geolocation);
    expect(onLocate).not.toHaveBeenCalled();
    expect(result.current.locating).toBe('idle');
  });

  it('is dropped when its answer comes while the tab is hidden, though no event said so', () => {
    const { geolocation, onLocate, result } = renderLocate();
    act(() => result.current.locate());
    setTabHidden(true);
    answer(geolocation);
    expect(onLocate).not.toHaveBeenCalled();
  });

  it('is dropped when Find me goes away (unmount)', () => {
    const { geolocation, onLocate, result, unmount } = renderLocate();
    act(() => result.current.locate());
    unmount();
    answer(geolocation);
    expect(onLocate).not.toHaveBeenCalled();
  });
});

it('gives way to a newer tap: only the latest answer counts', () => {
  const { geolocation, onLocate, result } = renderLocate();
  act(() => result.current.locate());
  const first = geolocation.getCurrentPosition.mock.calls[0]!;
  act(() => result.current.locate());
  act(() => {
    first[1]({ code: 3 });
  });
  expect(result.current.locating).toBe('busy');
  answer(geolocation);
  expect(onLocate).toHaveBeenCalledTimes(1);
  expect(result.current.locating).toBe('idle');
});

it('asks again after the tab comes back, on the next tap only', () => {
  const { geolocation, onLocate, result } = renderLocate();
  act(() => showTab(true));
  act(() => showTab(false));
  expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  act(() => result.current.locate());
  answer(geolocation);
  expect(onLocate).toHaveBeenCalledWith({
    lon: HERE.longitude,
    lat: HERE.latitude,
    accuracy: HERE.accuracy,
  });
});

it('notes a refusal only for the tap still current', () => {
  const { geolocation, result } = renderLocate();
  act(() => result.current.locate());
  refuse(geolocation);
  expect(result.current.locating).toBe('failed');
});
