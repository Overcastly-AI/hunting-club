// The page's parts the shots find and measure, and the page-side box helpers the checks share.
import { slot } from '../../src/map/slots';

/** My club's map box (the club view's ClubMap). */
export const CLUB_MAP = `${slot('clubView')} ${slot('map')}`;
/** The ground: the picture that takes the keys and the wheel, with its zoom and settled state. */
export const GROUND = slot('ground');
/** A stand a tap opens (not an editor's draft). */
export const STAND_BUTTON = `${slot('stand')}[role="button"]`;
/** An open sheet (packages/ui Sheet on the native dialog): a stand's details, phones' Layers. */
export const OPEN_SHEET = 'dialog[open][data-slot="sheet-content"]';
/**
 * The map chrome measured over My club's map: the pill (or the editor's), its conditions card,
 * the right edge's icon group and its note, Layers, Find your land or Search, the sheet, the
 * footer line and each legend chip of a layer on (public land's).
 */
export const CHROME = [
  slot('pill'),
  slot('editPill'),
  slot('conditions'),
  `${slot('controls')} > *`,
  slot('layers'),
  slot('placeSearch'),
  slot('sheet'),
  slot('footer'),
  `${slot('legend')} > *`,
].join(', ');

/** The shell's topbar and its sidebar beside the page (Shell.tsx, the kit's Sidebar). */
export const SHELL_TOPBAR_SLOT = '[data-slot="shell-topbar"]';
export const SHELL_SIDEBAR_SLOT = '[data-slot="sidebar"]';

/**
 * The surfaces over and beside the map: the stack, the pill, the sheet, a legend, Layers, Search
 * for a place, the desktop's side panel (Today) and the phone's tab bar under it (UI Director's
 * review of #370, 2026-12-11), a tooltip open, and the shell's topbar and sidebar beside it (the
 * review of #371, the same day).
 */
export const FLOATING_SURFACES = [
  slot('controls'),
  slot('pill'),
  slot('sheet'),
  slot('legend'),
  slot('layers'),
  slot('conditions'),
  slot('placeSearch'),
  slot('clubPanel'),
  '[data-slot="shell-tab-bar"]',
  '[data-slot="tooltip-content"]',
  SHELL_TOPBAR_SLOT,
  SHELL_SIDEBAR_SLOT,
];
/**
 * The inset round the map beside the sidebar and the shell's wrapper behind its corners: their own
 * fill and edge.
 */
export const MAP_FRAME = '[data-slot="sidebar-inset"], [data-slot="sidebar-wrapper"]';

/** Boxes in page px, from the page. */
export interface PageBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * The page-side helpers the checks below share: `box(el)`, `meets(a, b)`, `inside(a, b)`, and
 * `drawn(map, attr)`: where MapLibre draws the property line (`data-line`) or the lit-up zone
 * (`data-hot-zone`) on a map, in page px, as its ground says (null: not drawn).
 */
export const BOX_JS = `const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const drawn = (map, attr) => { const g = map?.querySelector('${slot('ground')}'); const v = g?.getAttribute(attr); if (!v) return null;
    const [l, t, r, b] = v.split(' ').map(Number); const m = g.getBoundingClientRect();
    return { left: m.left + l, top: m.top + t, right: m.left + r, bottom: m.top + b }; };
  const meets = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;`;

/** The map's zoom, kept on the page before an act moves the sheet. */
export const ZOOM_JS = `document.querySelector('${GROUND}').dataset.zoom`;

/** Stands and zones' two panes: the tables (stacked rows on a phone) and the map. */
export const PLACES_LIST = '[data-slot="places-list"]';
export const PLACES_MAP = '[data-slot="places-map"]';
/** A stand's or zone's name in its row: the button that selects it. */
export const placeRow = (name: string) => `${PLACES_LIST} button[aria-pressed]:has-text("${name}")`;

/** MapLibre's ground, every tile of its view loaded (MAP_SLOTS.basemap's `data-idle`). */
export const GROUND_DRAWN = `${slot('basemap')}[data-idle] canvas`;
