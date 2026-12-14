// What makes a fix good enough to pin a spot, and why the app says it asks for location.
import { HERE } from '../../test-utils/fakeMapLibre';
import { isPinFix, LOCATION_PERMISSION_COPY, PIN_FIX_LIMITS } from '../location';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

describe('a fix good enough to pin a spot (PIN_FIX_LIMITS)', () => {
  const NOW = 1_765_000_000_000;
  const fix = (accuracy: number, ageMs: number, seconds = false) => ({
    coords: {
      latitude: HERE.lat,
      longitude: HERE.lon,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: seconds ? (NOW - ageMs) / 1000 : NOW - ageMs,
  });
  const { maxAccuracyM, maxAgeMs } = PIN_FIX_LIMITS;

  it('takes a fresh, close fix, its time in ms (Android) or seconds (iOS)', () => {
    expect(isPinFix(fix(maxAccuracyM, maxAgeMs), NOW)).toBe(true);
    expect(isPinFix(fix(5, 10_000, true), NOW)).toBe(true);
  });

  it('refuses one too old or too rough, and an empty update', () => {
    expect(isPinFix(fix(5, maxAgeMs + 1), NOW)).toBe(false);
    expect(isPinFix(fix(maxAccuracyM + 1, 0), NOW)).toBe(false);
    expect(isPinFix(fix(1_500, 0), NOW)).toBe(false); // approximate location
    expect(isPinFix(null, NOW)).toBe(false);
  });
});

describe('why the app asks for location (iOS prompt and in-app explanation, both phones)', () => {
  it('says when it is shared: while checked in or while your Ask for a Hand is open', () => {
    const why = LOCATION_PERMISSION_COPY.askBody;
    expect(why).toMatch(/only while you are checked in or while your Ask for a Hand is open/);
    // Not "stays on this phone unless you are checked in": an open Ask for a Hand shares it too.
    expect(why).not.toMatch(/stays on this phone/);
    expect(why).not.toMatch(/\b(911|emergency|SOS)\b/i);
  });
});
