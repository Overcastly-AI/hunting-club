// The jsdom stand-ins every web test needs (modal <dialog>, ResizeObserver), from the UI kit.
import '@huntclub/ui/testing/setup';
import { clearQueryCache } from '../components/queryCache';
import { resetGrounds } from '../testing/fakeGround';

// Each test opens on an empty cache of club data, as a fresh tab does.
afterEach(() => {
  clearQueryCache();
  resetGrounds();
});

// jsdom has no WebGL: the map's ground is MapLibre's stand-in (src/testing/fakeGround.ts).
vi.mock('../map/maplibre', () => import('../testing/fakeGround'));
