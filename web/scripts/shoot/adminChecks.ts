// The admin pages' measures: every UI kit Button's drawn height, the 48 px touch hit areas, the
// stacked tables' rows and no words under 13 px.
import { TAB_BAR_MEDIA, TOUCH_MEDIA, sizes, webControlSize } from '@huntclub/design';
import { MEASURED_CONTROLS, type MeasuredControl } from '@huntclub/ui/kit/gallery';
import { type Page, type Shot } from './types';

/**
 * What the touch checks press: the shell's links, buttons and fields (sidebar, topbar, tab bar,
 * sign-in) and the page's own in the inset (fields, selects, row links, chips: UI review
 * 2026-12-09, second pass).
 */
export const SHELL_CHROME = ['sidebar', 'shell-topbar', 'shell-tab-bar', 'sign-in', 'sidebar-inset']
  .map((slot) => `[data-slot="${slot}"]`)
  .join(', ');
export const controlReport: string[] = [];
/**
 * The redesign's sizes (spec 3), measured: every UI kit Button its drawn height (a default one
 * 36 on a desktop, 48 on touch: `webControlSize`), and on touch every control of the shell and
 * the page takes a tap anywhere in the 48 x 48 square around its centre (its own hit area, never
 * a neighbour's).
 */
export const controlSizes = async (page: Page, label: string, problems: string[]) => {
  const touch = await page.evaluate<boolean>(`matchMedia(${JSON.stringify(TOUCH_MEDIA)}).matches`);
  await buttonHeights(page, touch, label, problems);
  // The 48 hit area grows wherever the kit draws its touch sizes (the kit's `hit`, TOUCH_MEDIA).
  if (touch) await touchHitAreas(page, label, problems);
};

/** Every UI kit Button its drawn height on this device (`webControlSize`). */
async function buttonHeights(page: Page, touch: boolean, label: string, problems: string[]) {
  const buttons = await page.evaluate<{ size: string; height: number; text: string }[]>(
    `[...document.querySelectorAll('[data-slot="button"]:not([data-variant="link"])')]
      .filter((el) => el.getClientRects().length && !el.closest('[aria-hidden="true"], [hidden]'))
      .map((el) => ({ size: el.dataset.size, height: el.getBoundingClientRect().height,
        text: (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 24) }))`,
  );
  const seen = new Map<string, number[]>();
  for (const b of buttons) {
    const control = MEASURED_CONTROLS[`button-${b.size}` as MeasuredControl];
    if (!control) continue;
    const want = webControlSize(control.height, touch ? 'touch' : 'desktop');
    seen.set(b.size, [...(seen.get(b.size) ?? []), Math.round(b.height * 10) / 10]);
    if (Math.abs(b.height - want) > 0.5)
      problems.push(`${label}: Button ${b.size} "${b.text}" is ${b.height}px tall, not ${want}`);
  }
  if (seen.size)
    controlReport.push(
      `${label}: Button ${[...seen].map(([size, hs]) => `${size} ${[...new Set(hs)].join('/')}`).join(', ')}`,
    );
}

/**
 * On touch, every control of the shell and the page (or of the sheet or menu open over them)
 * takes a tap anywhere in the 48 x 48 square around its centre.
 */
async function touchHitAreas(page: Page, label: string, problems: string[]) {
  const hit = sizes.minTapTarget;
  const misses = await page.evaluate<string[]>(
    `(() => {
      const out = [];
      // 3 px in from each corner of the square: a rounded box does not take its own corner tip.
      const half = ${hit / 2} - 3;
      const own = (el, at) => !!at && (el.contains(at) || at.contains(el) && at.dataset.slot === 'field-hit');
      // What is on top: an open sheet or menu (the page behind is inert or covered), else the shell.
      const top = document.querySelector('dialog[open], [data-slot="dropdown-menu-content"]');
      for (const el of top ? [top] : document.querySelectorAll(${JSON.stringify(SHELL_CHROME)})) {
        for (const c of el.querySelectorAll('a[href], button, input, select, [role^="menuitem"]')) {
          if (!c.getClientRects().length || c.disabled || c.closest('[aria-hidden="true"], [hidden], [inert]')) continue;
          const r = c.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          // A corner under the fixed tab bar is out of reach until the page scrolls (not the control's own).
          const tabs = document.querySelector('[data-slot="shell-tab-bar"]');
          const underTabs = (px, py) => !!tabs && !tabs.contains(c) && tabs.contains(document.elementFromPoint(px, py));
          const corners = [[x - half, y - half], [x + half, y - half], [x - half, y + half], [x + half, y + half]]
            .filter(([px, py]) => px >= 0 && py >= 0 && px < innerWidth && py < innerHeight && !underTabs(px, py));
          // Scrolled under fixed chrome (the tab bar, a sticky map band): out of reach until scrolled.
          if (!corners.length || !own(c, document.elementFromPoint(x, y))) continue;
          const miss = corners.find(([px, py]) => !own(c, document.elementFromPoint(px, py)));
          if (miss) out.push((c.getAttribute('aria-label') || c.textContent || c.name || c.tagName).trim().slice(0, 30)
            + ' (' + Math.round(r.width) + ' x ' + Math.round(r.height) + ')');
        }
      }
      return out;
    })()`,
  );
  for (const m of misses) problems.push(`${label}: ${m} has no ${hit} x ${hit} hit area`);
  controlReport.push(
    `${label}: touch hit areas ${misses.length ? 'missing on ' + misses.length : `${hit} x ${hit} on every control`}`,
  );
}
export const adminReport: string[] = [];
/**
 * The admin pages on the kit (redesign phase 3, spec 6.6): every Button its drawn height
 * (controlSizes); with the phone's tab bar, every DataTable stacked into rows 48 or taller (no
 * table to scroll sideways); and no words under 13 px anywhere on the page.
 */
export const adminChecks = async (page: Page, label: string, problems: string[]) => {
  await controlSizes(page, label, problems);
  const found = await page.evaluate<{ rows: number[]; tables: number; small: string[] }>(
    `(() => {
      const phone = matchMedia(${JSON.stringify(TAB_BAR_MEDIA)}).matches;
      const rows = [...document.querySelectorAll('[data-slot="data-table-row"]')]
        .filter((r) => r.getClientRects().length).map((r) => r.getBoundingClientRect().height);
      const tables = phone ? document.querySelectorAll('[data-slot="data-table"] table').length : 0;
      const small = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !el || !el.getClientRects().length) continue;
        if (el.closest('[aria-hidden="true"], .sr-only, svg, [hidden]')) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 13) small.push(n.textContent.trim().slice(0, 30) + ' (' + size + 'px)');
      }
      return { rows, tables, small: [...new Set(small)] };
    })()`,
  );
  const short = found.rows.filter((h) => h < sizes.minTapTarget - 0.5);
  for (const h of short) problems.push(`${label}: a stacked row is ${h}px tall, under 48`);
  if (found.tables) problems.push(`${label}: ${found.tables} table(s) not stacked on a phone`);
  for (const t of found.small) problems.push(`${label}: "${t}" is under 13 px`);
  adminReport.push(
    `${label}: ${found.rows.length ? `${found.rows.length} stacked rows, ${Math.round(Math.min(...found.rows))}px or taller` : 'tables'}, no text under 13 px${found.small.length ? ' (but ' + found.small.length + ')' : ''}`,
  );
};

/** A page's own check and then adminChecks. */

export const andAdmin =
  (check: NonNullable<Shot['check']>): NonNullable<Shot['check']> =>
  async (page, label, problems) => {
    await check(page, label, problems);
    await adminChecks(page, label, problems);
  };
