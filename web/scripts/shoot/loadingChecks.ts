// My club's cold-load placeholder, and the sign-in map pane covered edge to edge by the aerial.
import { DESKTOP_MEDIA, MAP_STYLE_ATTRIBUTE } from '@huntclub/design';
import { slot } from '../../src/map/slots';
import { BOX_JS, GROUND_DRAWN } from './selectors';
import { type Page } from './types';

export const paneReport: string[] = [];

/**
 * My club's cold-load placeholder (UI review 2026-12-09): the map in its stored style's own ground
 * (never the skeleton's grey), the sheet's peek with its header row at the view's foot on a phone,
 * or the side panel's Needs you rows beside the map on a desktop; none wider than the window.
 */
export const clubSkeleton = async (page: Page, label: string, problems: string[]) => {
  const seen = await page.evaluate<{
    ground: string;
    want: string;
    style: string | null;
    head: { bottom: number; height: number } | null;
    view: number;
    rows: number;
    wide: number;
  }>(`(() => {
    const map = document.querySelector('[data-shape="map"]');
    const box = (el) => el && el.getClientRects().length ? el.getBoundingClientRect() : null;
    const sheet = box(document.querySelector('[data-shape="sheet"]'));
    const view = box(document.querySelector('[data-shape="club"]'));
    const panel = document.querySelector('[data-shape="panel"]');
    const rows = panel && box(panel) ? panel.querySelectorAll('[data-shape="needs-you"] [data-shape="row"]').length : 0;
    const probe = document.createElement('div');
    probe.style.background = getComputedStyle(map).getPropertyValue('--map-style-ground');
    document.body.append(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      ground: getComputedStyle(map).backgroundColor, want, style: map.getAttribute(${JSON.stringify(MAP_STYLE_ATTRIBUTE)}),
      head: sheet && { bottom: Math.round(view.bottom - sheet.bottom), height: Math.round(sheet.height) },
      view: Math.round(view.height), rows,
      wide: document.documentElement.scrollWidth - innerWidth,
    };
  })()`);
  if (!seen.style) problems.push(`${label}: the map placeholder names no map style`);
  if (seen.ground !== seen.want)
    problems.push(
      `${label}: the map placeholder is ${seen.ground}, not its style's ground ${seen.want}`,
    );
  const desktop = await page.evaluate<boolean>(
    `matchMedia(${JSON.stringify(DESKTOP_MEDIA)}).matches`,
  );
  if (desktop) {
    if (seen.rows < 1) problems.push(`${label}: no Needs you rows in the side panel placeholder`);
  } else if (!seen.head || seen.head.bottom !== 0 || seen.head.height < 48)
    problems.push(
      `${label}: the sheet's header row is not at the view's foot (${JSON.stringify(seen.head)})`,
    );
  if (seen.wide > 0)
    problems.push(`${label}: the placeholder is ${seen.wide}px wider than the window`);
};

/**
 * The sign-in map pane (spec 6.3) is aerial edge to edge: every point of the rounded inset, on an
 * 8 px grid, lies on MapLibre's drawn ground (no plain ground showing), and the property is whole
 * inside it.
 */

export const mapPaneCovered = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<{
    shown: boolean;
    open: number;
    points: number;
    property: boolean;
  }>(
    `(() => { ${BOX_JS}
      const map = document.querySelector('${slot('map')}');
      if (!map || !map.getClientRects().length) return { shown: false, open: 0, points: 0, property: true };
      const pane = box(map);
      const tiles = [...map.querySelectorAll('${GROUND_DRAWN}')].map(box);
      let open = 0, points = 0;
      for (let y = pane.top + 1; y < pane.bottom - 1; y += 8)
        for (let x = pane.left + 1; x < pane.right - 1; x += 8) {
          points++;
          if (!tiles.some((t) => x >= t.left - 0.5 && x <= t.right + 0.5 && y >= t.top - 0.5 && y <= t.bottom + 0.5)) open++;
        }
      const line = drawn(map, 'data-line');
      return { shown: true, open, points, property: !!line && inside(line, pane) };
    })()`,
  );
  if (!found.shown) return;
  paneReport.push(`${label}: ${found.points - found.open} of ${found.points} points on the aerial`);
  if (found.open)
    problems.push(
      `${label}: the sign-in map pane shows plain ground at ${found.open} of ${found.points} points`,
    );
  if (!found.property)
    problems.push(`${label}: the property is not whole inside the sign-in map pane`);
};
