// The map's credit inside the map, and the night styles' surfaces (Night Scout's shell, Red light's
// reds, the tooltips): checked as the browser draws them.
import { type Rect, mapChrome, sizes } from '@huntclub/design';
import { colorsIn, isNearWhite, offRedLight } from '@huntclub/design/testing';
import { CREDIT_FIT, CREDIT_WORDS } from '@huntclub/shared';
import { slot } from '../../src/map/slots';
import { FLOATING_SURFACES, MAP_FRAME, SHELL_SIDEBAR_SLOT, SHELL_TOPBAR_SLOT } from './selectors';
import { type Page, type ShotCheck } from './types';

/**
 * The footer's credit on one line inside the map, beside the side sheet: its words end inside
 * the map's right edge, and wherever it is not whole its info button is there, a 48 px target
 * inside the map (UAT 2026-12-11: the whole credit ran off the edge, cut after "Tile").
 */
export const creditInsideMap: ShotCheck = async (page, label, problems) => {
  const found = await page.evaluate<{
    form: string | null;
    words: { right: number; lines: number } | null;
    info: { left: number; right: number; width: number; height: number } | null;
    map: { right: number };
  } | null>(
    `(() => {
      const map = document.querySelector('${slot('map')}');
      if (!map) return null;
      const text = map.querySelector('svg ${slot('credit')}');
      const button = map.querySelector('button[aria-label="${CREDIT_WORDS.button}"]');
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; };
      return {
        form: text ? text.getAttribute('data-credit') : (button ? 'collapsed' : null),
        words: text ? { right: text.getBoundingClientRect().right, lines: text.querySelectorAll('tspan').length } : null,
        info: button ? box(button) : null,
        map: { right: map.getBoundingClientRect().right },
      };
    })()`,
  );
  if (!found) return void problems.push(`${label}: no map`);
  const { form, words, info, map } = found;
  if (words && words.lines > 1) problems.push(`${label}: the credit takes ${words.lines} lines`);
  if (words && words.right > map.right - mapChrome.inset + 1)
    problems.push(`${label}: the credit runs off the map (${words.right} > ${map.right})`);
  if (form !== 'full' && !info) problems.push(`${label}: a ${form} credit with no info button`);
  const target = sizes.minTapTarget;
  if (info && (info.width < target || info.height < target))
    problems.push(`${label}: the credit's info button is ${info.width} x ${info.height}`);
  if (info && info.left + (target + CREDIT_FIT.icon) / 2 > map.right)
    problems.push(`${label}: the credit's info icon is off the map`);
  console.log(`${label}: credit ${form}`);
};

/**
 * On Night Scout the shell round the map (the topbar, the sidebar, the inset and its wrapper) is
 * the dark theme's: no near-white fill under it, whatever the page's theme (UI Director's review
 * of #371, 2026-12-11: a white topbar slab over the dark map). A transparent part is read through
 * to the fill it shows.
 */
export const nightShell: ShotCheck = async (page, label, problems) => {
  const fills = await page.evaluate<string[]>(
    `[${JSON.stringify([SHELL_TOPBAR_SLOT, SHELL_SIDEBAR_SLOT, MAP_FRAME].join(', '))}].flatMap((s) => [...document.querySelectorAll(s)]).map((el) => {
      for (let at = el; at; at = at.parentElement) {
        const fill = getComputedStyle(at).backgroundColor;
        if (!/rgba\([^)]*,\s*0\)/.test(fill)) return fill;
      }
      return '';
    })`,
  );
  const light = fills.filter((fill) => colorsIn(fill).some(isNearWhite));
  if (light.length) problems.push(`${label}: the shell round Night Scout is ${light.join(', ')}`);
};

/**
 * On Red light the floating surfaces, as the browser draws them (computed fills, words and
 * edges, every element in them, and a search field's clear icon once it has text), and the
 * frame round the map keep to its reds: nothing near-white or blue, whatever the page's theme
 * (UI Director's rulings, 2026-12-11).
 */
export const redLightSurfaces: ShotCheck = async (page, label, problems) => {
  const drawn = await page.evaluate<string[]>(
    `(() => {
      const drawn = (el, pseudo) => { const c = getComputedStyle(el, pseudo); return [c.backgroundColor, c.color, c.borderTopColor, c.fill, c.stroke]; };
      const surfaces = ${JSON.stringify(FLOATING_SURFACES)}
        .flatMap((s) => [...document.querySelectorAll(s)])
        .flatMap((el) => [el, ...el.querySelectorAll('*')]);
      const frame = [...document.querySelectorAll('${MAP_FRAME}')].flatMap((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.borderBottomColor]; });
      return [...surfaces.flatMap((el) => drawn(el)), ...frame];
    })()`,
  );
  // A search field's clear icon is a pseudo-element no script can read the colour of: read its
  // pixels, at the field's end, where the browser draws it once there is text.
  const clears = await page.evaluate<Rect[]>(
    `[...document.querySelectorAll('input[type="search"]')].filter((el) => el.value).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.right - ${SEARCH_CLEAR_ROOM}, y: r.top + 1, width: ${SEARCH_CLEAR_ROOM} - 1, height: r.height - 2 };
    })`,
  );
  for (const clip of clears) drawn.push(...(await pixelsIn(page, clip)));
  const off = offRedLight(drawn.filter((value) => !/rgba\([^)]*,\s*0\)/.test(value)));
  const more = off.length > 6 ? ` and ${off.length - 6} more` : '';
  if (off.length)
    problems.push(`${label}: Red light's surfaces draw ${off.slice(0, 6).join(', ')}${more}`);
};

/** The end of a search field where its clear icon is drawn, in px (the icon and the field's padding). */
export const SEARCH_CLEAR_ROOM = 32;

/**
 * Every colour drawn in `clip` of the window, as `#RRGGBB`: the screenshot decoded in the page (a
 * blob, no address, so the page's CSP is untouched).
 */
export async function pixelsIn(page: Page, clip: Rect): Promise<string[]> {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate<string[]>(
    `(async () => {
      const bytes = Uint8Array.from(atob('${png}'), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const seen = new Set();
      for (let i = 0; i < data.length; i += 4)
        seen.add('#' + [data[i], data[i + 1], data[i + 2]].map((n) => n.toString(16).padStart(2, '0')).join(''));
      return [...seen];
    })()`,
  );
}

/**
 * A tooltip over a night style is that style's dark surface with light (or red) words: never a
 * near-white slab (UI Director's review of #370, 2026-12-11: Night Scout's was #ECEEEC).
 */
export const nightTooltip: ShotCheck = async (page, label, problems) => {
  const fill = await page.evaluate<string>(
    `getComputedStyle(document.querySelector('[data-slot="tooltip-content"]')).backgroundColor`,
  );
  if (colorsIn(fill).some(isNearWhite)) problems.push(`${label}: the tooltip is ${fill}`);
};
