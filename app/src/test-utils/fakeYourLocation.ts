// A stand-in for useYourLocation: your position on this phone, for a test to set. Mock the hook
// with `jest.requireActual('…/test-utils/fakeYourLocation').fakeYourLocationModule`.
import type { LatLon } from '@huntclub/mesh';

export const fakeYourLocation = {
  position: null as LatLon | null,
  accuracy: null as number | null,
  locate: jest.fn<Promise<LatLon | null>, []>(),
};

export const fakeYourLocationModule = { useYourLocation: () => fakeYourLocation };

/** Before each test: at `start` (none by default: location off, or no fix yet), finding nothing. */
export function fakeYourLocationHooks(start: LatLon | null = null) {
  beforeEach(() => {
    fakeYourLocation.position = start;
    fakeYourLocation.accuracy = null;
    fakeYourLocation.locate.mockReset().mockResolvedValue(null);
  });
}
