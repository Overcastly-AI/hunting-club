// Checks of Stands and zones: the map beside the list, a selected stand centred and a zone filling
// the map, the selected row in view, every row's Actions whole.
import { SHORT_MEDIA } from '@huntclub/design';
import { slot } from '../../src/map/slots';
import { BOX_JS, PLACES_LIST, PLACES_MAP, type PageBox } from './selectors';
import { type Page } from './types';

export const standsReport: string[] = [];
/**
 * The Stands page's map and list (UAT 12-02): on a phone on its side the map is beside the list
 * (not a 137 px band) and runs the height between the bars; the property fills the map.
 */
export const standsLayout = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<{
    short: boolean;
    map: PageBox;
    list: PageBox;
    line: PageBox | null;
  }>(
    `(() => { ${BOX_JS}
      const line = drawn(document.querySelector('${PLACES_MAP}'), 'data-line');
      const lines = line ? [line] : [];
      return {
        short: matchMedia(${JSON.stringify(SHORT_MEDIA)}).matches,
        map: box(document.querySelector('${PLACES_MAP}')),
        list: box(document.querySelector('${PLACES_LIST}')),
        line: lines.length ? { left: Math.min(...lines.map((l) => l.left)), top: Math.min(...lines.map((l) => l.top)),
          right: Math.max(...lines.map((l) => l.right)), bottom: Math.max(...lines.map((l) => l.bottom)) } : null,
      };
    })()`,
  );
  const { short, map, list, line } = found;
  const mapH = map.bottom - map.top;
  const mapW = map.right - map.left;
  if (!line) return void problems.push(`${label}: no property line on the map`);
  const fill = Math.max((line.right - line.left) / mapW, (line.bottom - line.top) / mapH);
  standsReport.push(
    `${label}: map ${Math.round(mapW)} x ${Math.round(mapH)} px, the property ${Math.round(line.right - line.left)} x ${Math.round(line.bottom - line.top)} px (${Math.round(fill * 100)}%)`,
  );
  if (short && map.left < list.right - 1)
    problems.push(`${label}: on a short window the map is not beside the list`);
  if (short && mapH < list.bottom - list.top - 1)
    problems.push(`${label}: the map (${Math.round(mapH)} px) is shorter than the list pane`);
  if (fill < STANDS_FILL)
    problems.push(`${label}: the property fills only ${Math.round(fill * 100)}% of the map`);
};
/** How much of the map's width or height the property (or a selected zone) takes, at least. */
export const STANDS_FILL = 0.6;
/** The selected row (UAT 12-02): whole in the window, and clear of a sticky map band over it. */
export const rowInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const row = document.querySelector('${PLACES_LIST} button[aria-pressed="true"]')?.closest('tr, li');
      if (!row) return ['no row is selected'];
      const r = box(row);
      const out = [];
      if (r.top < -1 || r.bottom > innerHeight + 1) out.push('the selected row is off screen ' + JSON.stringify(r));
      if (meets(r, box(document.querySelector('${PLACES_MAP}')))) out.push('the selected row is under the map');
      const pane = box(document.querySelector('${PLACES_LIST}'));
      if (!inside(r, { ...pane, top: Math.max(pane.top, 0), bottom: Math.min(pane.bottom, innerHeight) }))
        out.push('the selected row is outside the list pane');
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};
/** A stand's row selected: its marker centred in the map, and its row in view. */
export const standSelected = async (page: Page, label: string, problems: string[]) => {
  const off = await page.evaluate<number>(
    `(() => {
      const m = document.querySelector('${PLACES_MAP}').getBoundingClientRect();
      const s = document.querySelector('${slot('stand')}[data-selected] ${slot('standHit')}').getBoundingClientRect();
      return Math.max(Math.abs(s.left + s.width / 2 - (m.left + m.width / 2)) / m.width,
        Math.abs(s.top + s.height / 2 - (m.top + m.height / 2)) / m.height);
    })()`,
  );
  // Centred between the padding and the footer line: well inside the middle third.
  if (off > 0.2)
    problems.push(`${label}: the selected stand is not centred (${Math.round(off * 100)}% off)`);
  await rowInView(page, label, problems);
};
/** A zone's row selected: the map fits the zone, and its row is in view. */
export const zoneSelected = async (page: Page, label: string, problems: string[]) => {
  const fill = await page.evaluate<number>(
    `(() => { ${BOX_JS}
      const m = document.querySelector('${PLACES_MAP}').getBoundingClientRect();
      const a = drawn(document.querySelector('${PLACES_MAP}'), 'data-hot-zone');
      return a ? Math.max((a.right - a.left) / m.width, (a.bottom - a.top) / m.height) : 0;
    })()`,
  );
  standsReport.push(`${label}: the selected zone takes ${Math.round(fill * 100)}% of the map`);
  if (fill < STANDS_FILL)
    problems.push(`${label}: the selected zone fills only ${Math.round(fill * 100)}% of the map`);
  await rowInView(page, label, problems);
};

/**
 * Every row's Actions button is whole inside the tables' pane, as the page opens (no sideways
 * scroll to reach it), and the tab bar, where there is one, is no wider than the window.
 */
export const rowActionsInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<{ cut: string[]; tabBar: number }>(
    `(() => {
      const pane = document.querySelector('[data-slot="places-list"]').getBoundingClientRect();
      const cut = [...document.querySelectorAll('button[aria-label^="Actions for"]')]
        .filter((b) => b.getClientRects().length)
        .filter((b) => { const r = b.getBoundingClientRect(); return r.left < pane.left || r.right > pane.right + 0.5; })
        .map((b) => b.getAttribute('aria-label'));
      const bar = document.querySelector('[data-slot="shell-tab-bar"]');
      return { cut, tabBar: bar ? bar.getBoundingClientRect().width - window.innerWidth : 0 };
    })()`,
  );
  for (const name of found.cut) problems.push(`${label}: ${name} is cut off`);
  if (found.tabBar > 0.5)
    problems.push(`${label}: the tab bar is ${found.tabBar}px wider than the window`);
};
