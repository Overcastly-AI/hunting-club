// The jsdom stand-ins every web test needs (modal <dialog>, ResizeObserver), from the UI kit.
import '@huntclub/ui/testing/setup';
import { clearQueryCache } from '../components/queryCache';

// Each test opens on an empty cache of club data, as a fresh tab does.
afterEach(() => clearQueryCache());
