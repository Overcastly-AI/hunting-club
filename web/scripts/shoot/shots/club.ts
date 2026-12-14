// My club's shots: at rest, its places and editors, and with nothing drawn yet.
import { APP_LABELS } from '@huntclub/shared';
import { DEMO_SMALL_ZONE } from '../../../src/demo/demoServices';
import { slot } from '../../../src/map/slots';
import { controlSizes } from '../adminChecks';
import {
  drawnAfter,
  openLayers,
  openPill,
  openSearch,
  publicLandLegendOpen,
  publicLandOn,
  sheetFull,
  sheetHalf,
  sheetHalfFrom,
  topo,
} from '../mapActions';
import {
  fillsOpenMap,
  layersInView,
  pillCardChecks,
  sheetKeepsView,
  standFieldsInView,
} from '../mapChecks';
import {
  AT_THE_PROPERTY,
  addStand,
  drawLine,
  editLine,
  editStand,
  editZone,
  editZoneFromRow,
  openPicker,
  openStand,
  zoomToNames,
} from '../standActions';
import { creditInsideMap } from '../surfaceChecks';
import { type Page, type Shot } from '../types';
import { ONCE, ONCE_EACH, PHONES, SIDE_CREDIT_VIEWPORTS } from '../viewports';

/** My club at rest and its chrome opened: names, Search, Layers, the pill, the sheet, Topo. */
export const MY_CLUB_SHOTS: readonly Shot[] = [
  { name: 'my-club', scenario: 'trial', hash: '#/club', coverage: 'budget' },
  // Zoomed in: stand and zone names show, each clear of every stand.
  {
    name: 'my-club-names',
    scenario: 'trial',
    hash: '#/club',
    act: zoomToNames,
    coverage: 'budget',
  },
  {
    name: 'my-club-search',
    scenario: 'trial',
    hash: '#/club',
    act: openSearch,
    coverage: 'report',
  },
  {
    name: 'my-club-layers',
    scenario: 'trial',
    hash: '#/club',
    act: openLayers,
    coverage: 'report',
    check: layersInView,
  },
  {
    name: 'my-club-pill',
    scenario: 'trial',
    hash: '#/club',
    act: openPill,
    coverage: 'report',
    // A desktop has no pill at rest: Today is in its side panel.
    only: PHONES,
    check: pillCardChecks,
  },
  {
    name: 'my-club-sheet',
    scenario: 'trial',
    hash: '#/club',
    act: sheetHalfFrom,
    coverage: 'report',
    only: PHONES,
    check: sheetKeepsView,
  },
  {
    name: 'my-club-sheet-full',
    scenario: 'trial',
    hash: '#/club',
    act: sheetFull,
    coverage: 'report',
    only: PHONES,
  },
  { name: 'my-club-topo', scenario: 'trial', hash: '#/club', act: topo, only: ONCE_EACH },
];

/** My club with public land, the credit, the panel, a stand and each editor open. */
export const MY_CLUB_PLACES_SHOTS: readonly Shot[] = [
  // Public land on: its legend chip folded to one line is chrome, held to the budget; opened to
  // every class it is reported, as a raised sheet is.
  {
    name: 'my-club-public-land',
    scenario: 'trial',
    hash: '#/club',
    act: publicLandOn,
    coverage: 'budget',
  },
  {
    name: 'my-club-public-land-legend',
    scenario: 'trial',
    hash: '#/club',
    act: publicLandLegendOpen,
    coverage: 'report',
  },
  // UAT 2026-12-11: on a phone on its side (Hybrid, the default) the credit fits beside the side
  // sheet, on one line inside the map, with its info button wherever it is not whole.
  {
    name: 'my-club-side-credit',
    scenario: 'trial',
    hash: '#/club',
    viewports: SIDE_CREDIT_VIEWPORTS,
    check: creditInsideMap,
  },
  // UAT 2026-12-11: public land on, Layers open: Low, Medium, Full across the row, Legend on its
  // own line under them (as the app's row).
  {
    name: 'my-club-public-land-layers',
    scenario: 'trial',
    hash: '#/club',
    act: async (page) => {
      await publicLandOn(page);
      await openLayers(page);
    },
    only: [
      [1280, 'dark'],
      [390, 'dark'],
    ],
  },
  // The desktop panel's end: Out now and the overdue alert, one line each, and the club summary.
  {
    name: 'my-club-panel-end',
    scenario: 'trial',
    hash: '#/club',
    act: async (page) => {
      await page.evaluate(
        `(() => { const side = document.querySelector('${slot('clubPanel')}'); side.scrollTop = side.scrollHeight; })()`,
      );
      await page.waitForTimeout(250);
    },
    only: ONCE,
  },
  { name: 'my-club-stand', scenario: 'trial', hash: '#/club', act: openStand },
  // Stands that share the spot at this zoom: a tap asks which one.
  { name: 'my-club-stand-picker', scenario: 'trial', hash: '#/club', act: openPicker },
  { name: 'my-club-stand-edit', scenario: 'trial', hash: '#/club', act: editStand },
  {
    name: 'my-club-stand-add',
    scenario: 'trial',
    hash: '#/club',
    act: addStand,
    coverage: 'budget',
    check: fillsOpenMap,
  },
  // Show more while placing a stand: its name and type.
  {
    name: 'my-club-stand-fields',
    scenario: 'trial',
    hash: '#/club',
    act: async (page) => {
      await addStand(page);
      await sheetHalf(page);
    },
    coverage: 'report',
    only: PHONES,
    check: standFieldsInView,
  },
  {
    name: 'my-club-line-edit',
    scenario: 'trial',
    hash: '#/club',
    act: editLine,
    coverage: 'budget',
    check: fillsOpenMap,
  },
  {
    name: 'my-club-zone-edit',
    scenario: 'trial',
    hash: '#/club',
    act: editZone,
    coverage: 'budget',
    check: fillsOpenMap,
  },
  // A 2 acre zone opened from its row (UAT 12-02): the zone, not the property, fills the open map.
  {
    name: 'my-club-small-zone-edit',
    scenario: 'smallZone',
    hash: '#/club',
    act: editZoneFromRow(DEMO_SMALL_ZONE.name),
    coverage: 'budget',
    check: fillsOpenMap,
  },
];

/** No club or no property yet: the prompt, drawing the line, Find me at the property. */
export const NO_LINE_SHOTS: readonly Shot[] = [
  {
    name: 'my-club-no-club',
    scenario: 'noClub',
    hash: '#/club',
    only: ONCE_EACH,
    check: controlSizes,
  },
  // Nothing drawn yet: Find your land asks where the land is (a prompt, measured, as Layers is).
  { name: 'my-club-no-line', scenario: 'noLine', hash: '#/club', coverage: 'report' },
  {
    name: 'my-club-draw',
    scenario: 'noLine',
    hash: '#/club',
    act: drawLine,
    geolocation: AT_THE_PROPERTY,
    coverage: 'budget',
  },
  // Find me at the property (UI review 2026-12-09, second pass): the accuracy ring's edge, cased
  // in the dot's ring colour, reads over the contours.
  {
    name: 'my-club-find-me',
    scenario: 'trial',
    hash: '#/club',
    act: async (page: Page) => {
      await drawnAfter(page, () => page.getByRole('button', { name: APP_LABELS.findMe }).click());
      await page.waitForSelector(slot('youAccuracyCasing'));
      await page.evaluate(`document.activeElement.blur()`);
    },
    // A fix good to 60 m, so the ring shows well outside the dot.
    geolocation: { ...AT_THE_PROPERTY, accuracy: 60 },
    only: ONCE_EACH,
  },
  { name: 'map-packs-no-line', scenario: 'noLine', hash: '#/maps', only: ONCE_EACH },
];
