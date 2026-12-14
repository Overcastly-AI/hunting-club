// What the shots do with stands and zones: tap or pick a stand, zoom to the names, open an editor,
// draw the property line, select a row on Stands and zones.
import { STAND_PICKER, mapChrome } from '@huntclub/design';
import { EDIT_MENU, polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { slot } from '../../src/map/slots';
import { keys, settle, sheetHalf } from './mapActions';
import { CLUB_MAP, GROUND, OPEN_SHEET, PLACES_LIST, STAND_BUTTON, placeRow } from './selectors';
import { type Page } from './types';

/**
 * My club with Big Oak Ladder's details open (the side panel; a bottom sheet on phones), opened
 * as a finger would (tapStand).
 */
export const openStand = async (page: Page) => {
  await tapStand(page, 'Big Oak Ladder');
  await page.waitForSelector(`${OPEN_SHEET} ${slot('standFact')}`);
  await page.waitForTimeout(250);
};
/**
 * The map has drawn the view a row selected (or an editor) asked for: ClubMap moves to a fit or
 * focus in an effect, a task after the render that shows the selection, and says so with
 * `data-settled`. Until then a stand measured is where the map is about to move it from.
 */
export const mapSettled = (page: Page) => page.waitForSelector(`${GROUND}[data-settled="true"]`);
/**
 * A tap on the middle of a stand's marker, which must land on a stand (never the chrome or a
 * name); where stands share the spot at this zoom it asks which stand (StandPicker): its row.
 */
export const tapStand = async (page: Page, stand: string) => {
  await mapSettled(page);
  const [x, y] = await standAt(page, stand);
  const onStand = await page.evaluate<boolean>(
    `!!document.elementFromPoint(${x}, ${y})?.closest('${STAND_BUTTON}')`,
  );
  if (!onStand) throw new Error(`${stand}'s middle (${x}, ${y}) is not on a stand`);
  await page.mouse.click(x, y);
  const asked = await page.evaluate<boolean>(
    `document.querySelector('${slot('standPicker')}')?.textContent.startsWith(${JSON.stringify(STAND_PICKER.title)}) ?? false`,
  );
  if (asked) await page.locator(`${slot('standPicker')} button[aria-label^="${stand},"]`).click();
};
/** The map's zoom and the page's own (pinch) scale. */
export const zooms = (page: Page) =>
  page.evaluate<{ map: number; page: number }>(
    `({ map: Number(document.querySelector('${GROUND}').dataset.zoom), page: visualViewport.scale })`,
  );
/** The middle of a stand's 48 px target, in page px. */
export const standAt = (page: Page, stand: string) =>
  page.evaluate<[number, number]>(
    `(() => {
      const s = [...document.querySelectorAll('${STAND_BUTTON}')].find((b) => b.getAttribute('aria-label').startsWith(${JSON.stringify(stand)} + ','));
      const r = s.querySelector('${slot('standHit')}').getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`,
  );
/**
 * My club zoomed in about Big Oak Ladder past the label zoom, where stand and zone names show,
 * then still. Wheel notches (half a level each) go to the map itself at the stand, wherever the
 * chrome sits over it (the pill, at some widths).
 */
export const zoomToNames = async (page: Page) => {
  const [x, y] = await standAt(page, 'Big Oak Ladder');
  for (let i = 0; i < 12 && (await zooms(page)).map < mapChrome.labels.minZoom + 0.25; i++) {
    await page.evaluate(
      `document.querySelector('${GROUND}').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true }))`,
    );
    await page.waitForTimeout(60);
  }
  await settle(page);
};

/**
 * My club zoomed out until stands share a spot, then a tap on Big Oak Ladder's middle: the
 * StandPicker asks which stand.
 */
export const openPicker = async (page: Page) => {
  await mapSettled(page);
  for (let i = 0; i < 8; i++) {
    const [x, y] = await standAt(page, 'Big Oak Ladder');
    await page.mouse.click(x, y);
    await page.waitForTimeout(150);
    if (await page.evaluate<boolean>(`!!document.querySelector('${slot('standPicker')}')`)) return;
    // A stand on its own opened its details: close them, then step out a level.
    await page.keyboard.press('Escape');
    await keys(page, '-');
  }
  throw new Error('no zoom put two stands on one spot');
};
/** My club with a placed stand open in the stand editor (from its details: Edit stand). */
export const editStand = async (page: Page) => {
  await openStand(page);
  await page.getByRole('button', { name: 'Edit stand' }).click();
  await page.waitForSelector(slot('standDraft'));
};
/**
 * My club with a zone open in the zone editor: a real click on its name where the map shows
 * it (from zoom 15, clear of every stand), else Edit in the list.
 */
export const editZone = async (page: Page) => {
  const name = `${slot('zoneButton')}[aria-label^="North 40"]`;
  const onMap = await page.evaluate<boolean>(`!!document.querySelector('${name}')`);
  if (onMap) {
    await page.locator(name).click();
    await page.waitForSelector(slot('drawCorner'));
    await settle(page);
  } else await editZoneFromRow('North 40')(page);
};
/**
 * My club with a zone open from its row in the sheet (raised to half first) or the desktop's
 * panel, as UAT 12-02 opened a 2 acre zone: the editor must fit the zone, not the property.
 */
export const editZoneFromRow = (zone: string) => async (page: Page) => {
  if (await page.evaluate<boolean>(`!!document.querySelector('${slot('sheet')}')`))
    await sheetHalf(page);
  await page.getByRole('button', { name: `Edit ${zone}` }).click();
  await page.waitForSelector(slot('drawCorner'));
  await settle(page);
};

/** My club with a new stand being placed (the "+" menu beside Stands and zones, Add stand). */
export const addStand = async (page: Page) => {
  await placesMenu(page, 'Add stand');
  await page.waitForSelector(slot('drawCross'));
  await settle(page);
};
/**
 * Picks `item` from the "+ Add" menu beside Stands and zones (in the panel, or the sheet at its
 * peek, where the button may be below the fold): focused and opened from the keyboard, as the
 * DropdownMenu opens on a key or a press, never a synthetic click.
 */
export const placesMenu = async (page: Page, item: string) => {
  await page.evaluate(`document.querySelector('${slot('placesAdd')}').focus()`);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[role="menu"]');
  await page.evaluate(
    `[...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === ${JSON.stringify(item)}).click()`,
  );
};
/**
 * My club with its property open in the editor (its row in Stands and zones, named "Edit" and
 * its visible label: Edit <name> · <acres>).
 */
export const editLine = async (page: Page) => {
  await page.evaluate(
    `document.querySelector('[aria-label^=${JSON.stringify(EDIT_MENU.edit(SAMPLE_PROPERTY.name))}]').click()`,
  );
  await page.waitForSelector(slot('drawCorner'));
  await settle(page);
};

/** The middle of the sample property: where "My location" puts the browser for the draw shot. */
const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
export const AT_THE_PROPERTY = { latitude: (south + north) / 2, longitude: (west + east) / 2 };
/**
 * My club with no property yet: Find me (the browser is at the property), one level
 * closer, Add property (Stands and zones, in the panel or the sheet), then four corners
 * tapped in the open map between the pill and the footer line.
 */
export const drawLine = async (page: Page) => {
  await page.getByRole('button', { name: 'Find me' }).click();
  await page.waitForTimeout(250);
  await keys(page, '+');
  // Off the map (no focus ring round it in the shot), then the "+" menu's Add property.
  await page.evaluate(`document.activeElement.blur()`);
  await placesMenu(page, EDIT_MENU.addProperty);
  await page.waitForSelector(slot('editPill'));
  const open = await page.evaluate<{ left: number; right: number; top: number; bottom: number }>(
    `(() => {
      const map = document.querySelector('${CLUB_MAP}').getBoundingClientRect();
      const pill = document.querySelector('${slot('editPill')}').getBoundingClientRect();
      const sheet = document.querySelector('${slot('sheet')}');
      const bottom = sheet ? sheet.getBoundingClientRect().top : map.bottom;
      return { left: map.left, right: map.right, top: pill.bottom + 24, bottom: bottom - 48 };
    })()`,
  );
  const x = (share: number) => open.left + (open.right - open.left) * share;
  const y = (share: number) => open.top + (open.bottom - open.top) * share;
  for (const [sx, sy] of [
    [0.2, 0.2],
    [0.75, 0.15],
    [0.8, 0.8],
    [0.35, 0.85],
  ] as const)
    await page.mouse.click(x(sx), y(sy));
  await settle(page);
};

/**
 * Stands and zones with Field Blind's row selected: its marker must turn selected and show its
 * name (the map's own label); then a tap on Big Oak Ladder's marker must select its row.
 */
export const linkStand = async (page: Page) => {
  await page.locator(placeRow('Field Blind')).click();
  await page.waitForSelector(
    `${slot('stand')}[data-selected][aria-label^="Field Blind,"] ${slot('standLabel')}`,
  );
  await tapStand(page, 'Big Oak Ladder');
  await page.waitForSelector(
    `${PLACES_LIST} button[aria-pressed="true"]:has-text("Big Oak Ladder")`,
  );
  // Back to Field Blind for the picture: the map centres on it.
  await page.locator(placeRow('Field Blind')).click();
  await mapSettled(page);
  await settle(page);
};
/** Stands and zones with Creek Bottom's row selected: the map fits the zone. */
export const pickZoneRow = async (page: Page) => {
  await page.locator(placeRow('Creek Bottom')).click();
  await mapSettled(page);
  await settle(page);
};
