// The browser tab going out of view and back, as the page sees it (`document.hidden` and a
// `visibilitychange` event), for tests of work that must stop in a background tab.
import { onTestFinished } from 'vitest';

/**
 * Sets `document.hidden` without telling the page (as when an answer lands before the event).
 * jsdom's own `hidden` (shown) is back when the test ends, pass or fail.
 */
export function setTabHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  onTestFinished(() => {
    // Drops the stand-in so jsdom's own getter answers again.
    Reflect.deleteProperty(document, 'hidden');
  });
}

/** Hides (`true`) or shows this tab and tells the page, as switching tabs does. */
export function showTab(hidden: boolean) {
  setTabHidden(hidden);
  document.dispatchEvent(new Event('visibilitychange'));
}
