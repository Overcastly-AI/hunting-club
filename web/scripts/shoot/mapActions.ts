// What the shots do on My club's map: Layers, Search, a style, public land, the pill, the sheet,
// the keys, Find me and 3D.
import { type Rect, mapChrome } from '@huntclub/design';
import {
  OVERLAY_LAYERS,
  PLACE_SEARCH_WORDS,
  SEARCH_CONTROL,
  TILT_CONTROL,
  mapStyleEntry,
} from '@huntclub/shared';
import { slot } from '../../src/map/slots';
import { CHROME, CLUB_MAP, GROUND, GROUND_DRAWN, ZOOM_JS } from './selectors';
import { type Page } from './types';

/** Chrome comes back once the map has been still this long (mapChrome.autoHide). */
export const settle = (page: Page) => page.waitForTimeout(mapChrome.autoHide.idleMs + 250);
/** My club's map and every visible piece of chrome over it, in page px. */
export const chromeRects = (page: Page) =>
  page.evaluate<{ map: Rect; overlays: Rect[] }>(
    `(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; };
      const shown = (el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0; };
      return {
        map: box(document.querySelector('${CLUB_MAP}')),
        overlays: [...document.querySelectorAll(${JSON.stringify(CHROME)})].filter(shown).map(box),
      };
    })()`,
  );
/** Opens the Layers popover from the icon stack. */
export const openLayers = async (page: Page) => {
  await page.getByRole('button', { name: 'Layers' }).click();
  await page.waitForSelector(slot('layers'));
};
/** Opens Search for a place from the icon stack. */
export const openSearch = async (page: Page) => {
  await page.getByRole('button', { name: SEARCH_CONTROL }).click();
  await page.waitForSelector(slot('placeSearch'));
};
/**
 * Closes Layers from the keyboard (Esc), then, once its focus has come back to the Layers button
 * (with its ring and tooltip, as Esc should), takes it off, so the shot shows neither.
 */
export const closeLayersQuietly = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.evaluate(`document.activeElement.blur()`);
  await page.waitForTimeout(250);
};
/** Picks a style in Layers by its name (the shared MAP_STYLES' label), then closes Layers. */
export const chooseStyle = (label: string) => async (page: Page) => {
  await openLayers(page);
  // The thumbnail's label (its radio is visually hidden under it), as a pointer picks it.
  await page.locator(`${slot('layers')} label:has-text("${label}")`).click();
  await closeLayersQuietly(page);
};
/** Switches the basemap to Topo (the property line's stronger stroke), then closes Layers. */
export const topo = chooseStyle('Topo');
/** Turns public land on from Layers, then closes it: its legend chip shows, folded. */
export const publicLandOn = async (page: Page) => {
  await openLayers(page);
  await page.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label }).click();
  await closeLayersQuietly(page);
  await page.waitForSelector(slot('legend'));
};
/**
 * Red light with its legend's head on the map and Layers open: every surface floating over the
 * map at once (UI Director's ruling, 2026-12-11).
 */
export const redLightLayersOpen = async (page: Page) => {
  await chooseStyle(mapStyleEntry('redLight').label)(page);
  await publicLandOn(page);
  await openLayers(page);
};

/** Red light with a place typed in Search for a place: its clear icon showing. */
export const redLightTypedSearch = async (page: Page) => {
  await chooseStyle(mapStyleEntry('redLight').label)(page);
  await openSearch(page);
  await page.getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field }).fill('Cass County');
};

/** The icon stack's Layers button hovered on a night style: its tooltip open. */
export const stackTooltipOn = (id: 'nightScout' | 'redLight') => async (page: Page) => {
  await chooseStyle(mapStyleEntry(id).label)(page);
  await page.locator(`${slot('controls')} button[aria-label="Layers"]`).hover();
  await page.waitForSelector('[data-slot="tooltip-content"]');
  await page.waitForTimeout(250);
};

/** Public land on with its legend chip opened to every class. */
export const publicLandLegendOpen = async (page: Page) => {
  await publicLandOn(page);
  await page.locator(`${slot('legend')} button[aria-expanded="false"]`).click();
  await page.waitForTimeout(250);
};
/** Drops the pill's conditions card (a popover under it, on every layout). */
export const openPill = async (page: Page) => {
  await page.getByRole('button', { name: /^Today at the property/ }).click();
  await page.waitForSelector(slot('conditions'));
};
/** Raises the sheet to half with its handle's button. */
export const sheetHalf = async (page: Page) => {
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.waitForTimeout(300);
};
/** Raises the sheet to full, where it covers the map and the map's chrome hides. */
export const sheetFull = async (page: Page) => {
  await sheetHalf(page);
  await sheetHalf(page);
};
/** Moves the map from the keyboard (+ zooms in), then waits for the chrome to come back. */
export const keys = async (page: Page, ...pressed: string[]) => {
  await page.evaluate(`document.querySelector('${GROUND}').focus()`);
  for (const key of pressed) await page.keyboard.press(key);
  await settle(page);
};

/** Raises the sheet to half, noting the map's zoom first (sheetKeepsView compares). */
export const sheetHalfFrom = async (page: Page) => {
  await page.evaluate(`window.__zoom = ${ZOOM_JS}`);
  await sheetHalf(page);
};

/**
 * 3D (the UI Director's MapLibre brief, item 4): Cheaha, Alabama's high point, as the reference
 * renders, where the browser says it is for the 3D shots.
 */
export const AT_CHEAHA = { latitude: 33.4853, longitude: -85.8086 };
/** Does `move`, then waits for every tile of the ground's new view (MAP_SLOTS.basemap's `data-idle`). */
export const drawnAfter = async (page: Page, move: () => Promise<unknown>) => {
  await page.evaluate(`delete document.querySelector('${slot('basemap')}').dataset.idle`);
  await move();
  await page.waitForLoadState('networkidle');
  await page.waitForSelector(GROUND_DRAWN);
};
/** Find me (at Cheaha), one level closer (MapLibre's zoom 14, the reference's), all drawn. */
export const atCheaha = async (page: Page) => {
  await drawnAfter(page, () => page.getByRole('button', { name: 'Find me' }).click());
  await drawnAfter(page, () => keys(page, '+'));
  await page.evaluate(`document.activeElement.blur()`);
  await settle(page);
};
/** One tap on 3D, then the tilted ground drawn (reduced motion: the tilt lands at once). */
export const tilt3d = async (page: Page) => {
  await drawnAfter(page, () => page.getByRole('button', { name: TILT_CONTROL }).click());
  await page.waitForSelector(`${slot('basemap')}[data-tilted="on"]`);
  await page.evaluate(`document.activeElement.blur()`);
  await settle(page);
};
