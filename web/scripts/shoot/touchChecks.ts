// Real touch on My club: a pinch from a stand and a double tap zoom the map, never the page.
import { mapChrome } from '@huntclub/design';
import { slot } from '../../src/map/slots';
import { CLUB_MAP, GROUND, OPEN_SHEET, STAND_BUTTON } from './selectors';
import { zooms } from './standActions';
import { type Cdp, type Page } from './types';

/**
 * Real touch on My club (CDP touch events, as a phone sends them): a pinch with one finger on a
 * stand and one beside it, then a double tap on open ground. The map zooms in each time; the page
 * never zooms and no stand opens. The double tap's two taps carry their own event times, a
 * finger's quick double tap apart (DOUBLE_TAP_GAP_MS, half mapChrome.gestures.doubleTapMs):
 * timed by the clock between two round trips to the browser, they were as far apart as a big
 * page took to draw the first tap (400 ms at 768 px), which is no double tap at all. Each zoom is
 * read once the map has moved, or after ZOOM_WAIT_MS if it never does.
 */
export async function touchChecks(page: Page, cdp: Cdp, label: string, problems: string[]) {
  const at = await touchPoints(page);
  const touch = touchSender(cdp);
  const before = await zooms(page);
  await pinch(touch, at.stand);
  const pinched = await zoomedFrom(page, before.map);
  const opened = await page.evaluate<boolean>(`!!document.querySelector('${OPEN_SHEET}')`);
  await doubleTap(touch, at.ground);
  const tapped = await zoomedFrom(page, pinched.map);
  touchReport.push(
    `${label}: pinch from a stand ${before.map.toFixed(2)} → ${pinched.map.toFixed(2)}, double tap → ${tapped.map.toFixed(2)}; page scale ${tapped.page}`,
  );
  if (!(pinched.map > before.map + 0.5)) problems.push(`${label}: a pinch did not zoom the map`);
  if (!(tapped.map > pinched.map + 0.5))
    problems.push(`${label}: a double tap did not zoom the map`);
  if (pinched.page !== 1 || tapped.page !== 1)
    problems.push(`${label}: the page zoomed (scale ${tapped.page})`);
  if (opened) problems.push(`${label}: a pinch opened the stand under it`);
}

type Point = readonly [number, number];
type Touch = (type: string, points: readonly Point[], timestamp?: number) => Promise<unknown>;

/** Where the fingers go: a stand's middle, and open ground near the map's left edge. */
const touchPoints = (page: Page) =>
  page.evaluate<{ stand: [number, number]; ground: [number, number] }>(
    `(() => {
      const s = document.querySelector('${STAND_BUTTON} ${slot('standHit')}').getBoundingClientRect();
      const m = document.querySelector('${CLUB_MAP}').getBoundingClientRect();
      return { stand: [s.left + s.width / 2, s.top + s.height / 2], ground: [m.left + 24, m.top + m.height * 0.45] };
    })()`,
  );

/** Sends one touch event with these fingers down. */
const touchSender =
  (cdp: Cdp): Touch =>
  (
    type: string,
    points: readonly Point[],
    /** The event's time, seconds since the epoch (CDP's), else when it is sent. */
    timestamp?: number,
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      ...(timestamp === undefined ? {} : { timestamp }),
    });

/** The map's zoom once it is no longer `from` (or after ZOOM_WAIT_MS, unchanged). */
const zoomedFrom = async (page: Page, from: number) => {
  await page
    .waitForFunction(
      `Number(document.querySelector('${GROUND}').dataset.zoom) !== ${from}`,
      undefined,
      {
        timeout: ZOOM_WAIT_MS,
      },
    )
    .catch(() => undefined);
  return zooms(page);
};

/** A pinch: one finger down on the stand, a second beside it, both spread apart. */
async function pinch(touch: Touch, [x, y]: Point) {
  await touch('touchStart', [[x, y]]);
  await touch('touchStart', [
    [x, y],
    [x + 60, y],
  ]);
  for (let i = 1; i <= 6; i++)
    await touch('touchMove', [
      [x - 10 * i, y],
      [x + 60 + 10 * i, y],
    ]);
  await touch('touchEnd', []);
}

/** A finger's quick double tap on `ground`, each tap carrying its own event time. */
async function doubleTap(touch: Touch, ground: Point) {
  const t0 = Date.now() / 1000;
  const gap = DOUBLE_TAP_GAP_MS / 1000;
  for (const start of [t0, t0 + gap]) {
    await touch('touchStart', [ground], start);
    await touch('touchEnd', [], start + TAP_HOLD_MS / 1000);
  }
}
export const touchReport: string[] = [];
/** A finger's quick double tap: the second tap half the map's double tap window after the first. */
const DOUBLE_TAP_GAP_MS = mapChrome.gestures.doubleTapMs / 2;
/** How long each tap's finger stays down. */
const TAP_HOLD_MS = 40;
/** The longest a gesture's zoom is waited for. */
const ZOOM_WAIT_MS = 2000;
