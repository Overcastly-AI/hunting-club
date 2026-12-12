// The jsdom stand-ins every web test needs (modal <dialog>, ResizeObserver), from the UI kit.
import '@huntclub/ui/testing/setup';
import { resetLoadingRun } from '../components/Loading';
import { clearQueryCache } from '../components/queryCache';
import { loadGround } from '../map/engine';
import { resetGrounds } from '../testing/fakeGround';

// Each test opens on an empty cache of club data, no run of placeholders and nothing kept in
// browser storage (a remembered Billing shape among it), as a fresh browser does.
beforeEach(() => resetLoadingRun());
afterEach(() => {
  clearQueryCache();
  resetGrounds();
  // Not in the node environment (kitServer.test.ts).
  globalThis.localStorage?.clear();
});

// jsdom has no WebGL: the map's ground is MapLibre's stand-in (src/testing/fakeGround.ts),
// loaded before each file's tests as a page that has opened a map before has it, so a map (and
// the club's stands and names on it) draws as it renders.
vi.mock('../map/maplibre', () => import('../testing/fakeGround'));
beforeAll(async () => {
  await loadGround();
});

// Layers asks the real tile host whether our hosted archives are up; no test reaches it
// (layerPicker's `missing` note is covered in @huntclub/shared and the app).
vi.mock('@huntclub/shared/useTileHost', () => ({
  useTileHost: () => ({ missing: [], signal: true }),
}));
