// Module stand-ins for the Map tab's screen tests (map/__tests__/mapScreen.*.test.tsx), kept apart
// from their helpers so a jest.mock factory loads only these. jest.mock is hoisted per file, so
// each test file applies them, with fakeMapLibre's and fakeYourLocation's:
//   jest.mock('expo-router', () => jest.requireActual('../../test-utils/mapScreenModules').router);
// mapScreenHooks (showMap.tsx) gives each test a fresh database and no saved areas.
import type { SqlDatabase } from '../db/types';
import type { MapPack } from '../map/mapPacks';

/** expo-router: the routes the Map tab opens, for a test to check. */
export const router = { router: { navigate: jest.fn(), push: jest.fn() } };

/** The phone's database, fresh for each test (the layer choices the Map tab keeps). */
export const phoneDb: { current: SqlDatabase | null } = { current: null };
export const sqlite = { useSQLiteContext: () => phoneDb.current };

/** An area saved on this phone, as the Map tab reads it. */
export type SavedPack = Pick<MapPack, 'bounds' | 'downloadedAt' | 'source' | 'status'>;
/** The areas saved on this phone, for each test to change. */
export const savedMaps: { packs: SavedPack[] } = { packs: [] };
export const mapPacks = {
  useMapPacks: () => ({
    packs: savedMaps.packs,
    progress: {},
    start: jest.fn(),
    remove: jest.fn(),
  }),
  useSavedMaps: () => savedMaps.packs,
};

/** The phone's cached forecast: wind and temperature, as the strip reads them. */
export const conditions = {
  useConditions: () => ({
    windMph: 6,
    windFromDeg: 315,
    temperatureF: 34,
    updated: null,
    updatedSpoken: null,
  }),
};

/** An iPhone 15 held upright (the status bar and the home indicator), or on its side (the notch). */
export const UPRIGHT = {
  width: 390,
  height: 844,
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};
export const ON_ITS_SIDE = {
  width: 852,
  height: 393,
  insets: { top: 0, bottom: 21, left: 59, right: 59 },
};
export type Phone = typeof UPRIGHT;

/** The held phone's safe-area insets and window (mapChromeRects' hold turns it). */
export const phoneInsets = { ...UPRIGHT.insets };
const phoneWindow = { width: UPRIGHT.width, height: UPRIGHT.height, scale: 3, fontScale: 1 };
export const safeArea = {
  ...jest.requireActual('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => phoneInsets,
};
export const windowDimensions = { __esModule: true, default: () => phoneWindow };

/** Turns the stand-ins to `phone`: its safe-area insets and its window. */
export function turnPhone(phone: Phone) {
  Object.assign(phoneInsets, phone.insets);
  Object.assign(phoneWindow, { width: phone.width, height: phone.height });
}
