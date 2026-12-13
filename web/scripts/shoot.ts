// Browser checks and screenshots of the admin over sample data (the dev-only demo, src/demo),
// served from the kit build with the real security headers (infra/src/security-headers.ts).
// For every page at 1280 and 390 px wide (Stands and zones also at 500 and on the iPhone audit's
// phones on their side, PHONE_VIEWPORTS; My club at CLUB_VIEWPORTS: 1280, a 768 tablet, a 390
// phone, an SE upright (375 x 667) and an 851 x 393 phone on its side, the last four with touch), in the dark and
// daylight themes (the audit's phones dark only), it checks:
// no Content-Security-Policy violation, no horizontal scroll, axe with no serious or critical
// issue, and that the phone's More sheet takes focus and gives it back to the More tab. On My
// club it measures the map chrome's real rects against the coverage budget (docs/DESIGN.md
// "Map chrome" 1, the shared measureCoverage) and fails above it at rest, while drawing and
// while placing a stand;
// every My club shot's coverage is printed. On every My club shot no zone name takes a tap at a
// stand's middle and no stand marker covers a zone name. Editors (property line, zone, Add
// stand) must fill the open map with the property (a saved area's editor, opened from its row:
// the zone, a 2 acre one too, as far as the deepest zoom goes), no corner handles overlapping;
// Layers must sit whole inside the map and off the sheet (Fit property and Zones on top); the
// pill's card keeps every cell to one line (at 375 too) and leaves Layers and Find me on top;
// raising the sheet must not move the map; and Show
// more while placing a stand opens at the top with Stand name and Type in sight (SE and iPhone
// 15 upright). Stands and zones (also on the phones on their side) must show the map beside the
// list on a short window, the property filling the map; a selected zone fills it, a selected stand
// is centred, and the selected row is in view, clear of the map. On the touch phones My club is also pinched (one finger
// on a stand) and double tapped with real touch events: the map must zoom and the page must not.
// On phones (PHONE_VIEWPORTS, from the iPhone audit)
// it checks that the sign-in email field is in the first screen on an SE and no sample map shows
// there, every tab and More are on screen either way up, the full-screen Club QR code opens at
// its top with the whole code in the window, Layers closed by a tap leaves no ring or tooltip, the More sheet (with the club and the
// account) and the stand drawer stay within the sheet's full detent with Sign out reachable, and
// the roster filter's words keep to one line ("phones" in the shot list runs only these). The
// admin pages (Club settings, Roster, Stands and zones, Harvests, Map packs, Billing) measure every Button,
// their DataTables stacked into rows 48 or taller with the tab bar, and no words under 13 px. The
// shell and sign-in (redesign 1b) are shot at SHELL_VIEWPORTS in both themes, measuring every UI
// kit Button's height and every shell control's 48 x 48 touch hit area. Screenshots (deviceScaleFactor 1) go to
// docs/redesign/<folder>/ (m2 unless named), optionally only the named shots. The sample
// property's committed aerial map pack (sample-pack/, built by scripts/sample-pack.ts) is
// served with range requests, as CloudFront serves packs: at the demo club's key (My club)
// and at the public sample key (sign-in).
// My club's live USGS tiles load from the one USGS host the CSP allows (through HTTPS_PROXY when
// set); the shots wait for the network to settle so the tiles are in the picture.
// Uses the preinstalled Playwright (never `playwright install`).
//
// Before the tile host is deployed (or to try a build), TILE_HOST_CONTOURS=<archive> and
// TILE_HOST_PUBLIC_LAND=<archive> stand in for it (tileHostStandIn.ts).
//
//   npm run build:kit -w @huntclub/web
//   cd web && NODE_USE_ENV_PROXY=1 NODE_PATH=/opt/node-tools/node_modules \
//     node ../scripts/run-ts.mjs scripts/shoot.ts [folder] [shot,shot,...]
import {
  basemapPalettes,
  breakpoints,
  type CoverageCheck,
  EDIT_PADDING,
  DESKTOP_MEDIA,
  FOOTER_ROW,
  formatCoverage,
  IPHONE_15_SCREEN,
  mapChrome,
  measureCoverage,
  MAP_STYLE_ATTRIBUTE,
  PHONE_VIEWPORTS,
  type PhoneViewport,
  SHORT_MEDIA,
  sizes,
  TAB_BAR_MEDIA,
  STAND_PICKER,
  THEME_STORAGE_KEY,
  themes,
  TOUCH_MEDIA,
  webControlSize,
  type Rect,
} from '@huntclub/design';
import {
  APP_LABELS,
  CLUB_MAP_LAYER_CHOICES,
  CREDIT_FIT,
  CREDIT_WORDS,
  EDIT_MENU,
  MAP_TILE_ORIGINS,
  isMapStyleChosen,
  CLUB_SWITCHER,
  DELETE_CLUB,
  LEAVE_CLUB,
  MAP_STYLES,
  mapStyleEntry,
  mapStyleIdOf,
  OVERLAY_LAYERS,
  parseLayerChoices,
  SECURE_KEYS,
  polygonBounds,
  PLACE_SEARCH_WORDS,
  SEARCH_CONTROL,
  signInCopy,
  TILT_CONTROL,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY, sampleClubRecords } from '@huntclub/shared/sample';
import { colorsIn, isNearWhite, offRedLight } from '@huntclub/design/testing';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import type { DemoScenario } from '../src/demo/demoScenarios';
import { DEMO_SMALL_ZONE } from '../src/demo/demoServices';
import { VIEW_ZOOM } from '../src/map/plan';
import { slot } from '../src/map/slots';
import { SHOW_FULL_SCREEN } from '../src/components/inviteCopy';
import {
  APP_STYLE_ATTRIBUTE,
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
} from '../src/components/firstPaint';
import { STEADY_ATTRIBUTE } from '../src/components/shapes';
import { CLUB_SHAPE_CLUB, CLUB_SHAPE_PREFIX } from '../src/clubShape';
import { LAYERS_STORAGE_KEY } from '../src/map/storedMapStyle';
import { PAGES } from '../src/shell/routes';
import { MORE_LABEL, TABS } from '../src/shell/tabBar';
import { MEASURED_CONTROLS, type MeasuredControl } from '@huntclub/ui/kit/gallery';
import { UI_KIT_HASH } from '../src/kit/routes';
import { serveKit } from './kitServer';
import { standInArchives, standInTileHost, type RoutableContext } from './tileHostStandIn';

const WEB = process.cwd();
const [FOLDER = 'm2', ONLY_SHOTS] = process.argv.slice(2);
const OUT = resolve(WEB, '../docs/redesign', FOLDER);
interface Viewport {
  /** In the file name: the width, or the phone's name. */
  name: string;
  width: number;
  height: number;
  /** A phone with touch (isMobile: the page can be pinch-zoomed, as Safari can). */
  touch?: boolean;
  /** Only these pages are shot here (default: every page). */
  pages?: readonly string[];
}
/** My club's map, and Stands and zones' list beside the map, at the in-between width. */
const MAP_PAGES = ['#/club', '#/stands'] as const;
/** On a phone on its side the Stands page is two panes too (UAT 12-02: a 137 px map band). */
const LANDSCAPE_PAGES = MAP_PAGES;
const VIEWPORTS: readonly Viewport[] = [
  { name: '1280', width: 1280, height: 860 },
  // The map-chrome review's in-between width.
  { name: '500', width: 500, height: 844, pages: MAP_PAGES },
  { name: '390', width: 390, height: 844 },
  // The iPhone audit (2026-11-28): CSS px of each phone's browser viewport.
  {
    name: 'iphone15-landscape',
    width: IPHONE_15_SCREEN.height,
    height: IPHONE_15_SCREEN.width,
    touch: true,
    pages: LANDSCAPE_PAGES,
  },
  { name: 'promax-landscape', width: 932, height: 430, touch: true, pages: LANDSCAPE_PAGES },
  // The same two on their side in Safari with its bars showing (PHONE_VIEWPORTS): the shortest maps.
  ...(
    [
      ['iphone15-safari-landscape', PHONE_VIEWPORTS.iphone15Landscape],
      ['promax-safari-landscape', PHONE_VIEWPORTS.proMaxLandscape],
    ] as const
  ).map(([name, { width, height }]) => ({
    name,
    width,
    height,
    touch: true,
    pages: LANDSCAPE_PAGES,
  })),
];
const viewportsFor = (shot: Shot) =>
  shot.viewports ??
  VIEWPORTS.filter((v) => !v.pages || v.pages.includes(shot.hash)).filter(
    // The phones take every My club shot with no `only`, and those whose `only` names their width.
    (v) => !v.touch || !shot.only || shot.only.some(([w]) => w === v.width),
  );
/** A phone's window size (PHONE_VIEWPORTS), as a viewport's. */
const sizeOf = ({ width, height }: PhoneViewport) => ({ width, height });
/**
 * The shell and sign-in review (redesign 1b): a desktop with a mouse, a tablet, an SE upright
 * and a phone on its side, the last three with touch; every one in both themes.
 */
const SHELL_VIEWPORTS: readonly Viewport[] = [
  { name: '1280', width: 1280, height: 800 },
  { name: '768', width: 768, height: 1024, touch: true },
  // The smallest current iPhone upright (PHONE_VIEWPORTS), its whole screen.
  { name: '375', ...sizeOf(PHONE_VIEWPORTS.sePortrait), touch: true },
  { name: '851x393', width: 851, height: 393, touch: true },
];
/**
 * My club (redesign 2a): a desktop with a mouse, a tablet, a phone upright, an SE upright (the
 * shortest upright map, with the editors' draw bar in its peek) and a phone on its side (the side
 * sheet), the last four with touch; every one in both themes.
 */
const CLUB_VIEWPORTS: readonly Viewport[] = [
  SHELL_VIEWPORTS[0]!,
  SHELL_VIEWPORTS[1]!,
  { name: '390', width: 390, height: 844, touch: true },
  SHELL_VIEWPORTS[2]!,
  SHELL_VIEWPORTS[3]!,
];
/** The shell round a night map at the desktop and the smallest docked width (1024). */
const NIGHT_SHELL_VIEWPORTS: readonly Viewport[] = [
  SHELL_VIEWPORTS[0]!,
  { name: '1024', width: 1024, height: 768 },
];
/** File name word for each stored theme preference. */
const THEMES = { dark: 'dark', light: 'daylight' } as const;

interface Shot {
  name: string;
  scenario: string;
  hash: string;
  /** What shows once the page is up (default: the page's h1). */
  ready?: string;
  /** Runs after the page settles, before the checks (e.g. opens a dialog). */
  act?: (page: Page) => Promise<void>;
  /** Only these widths and themes (default: every one). States beyond the main one are shot once. */
  only?: readonly (readonly [number, keyof typeof THEMES])[];
  /** Where the browser says it is (granted), for "My location". */
  geolocation?: { latitude: number; longitude: number; accuracy?: number };
  /** My club's map chrome: measured, and with `budget` failing the run above the budget. */
  coverage?: CoverageCheck;
  /** Checks of this state after `act`, adding what is wrong to `problems`. */
  check?: (page: Page, label: string, problems: string[]) => Promise<void>;
  /** Only these viewports, each in both themes (default: VIEWPORTS, the phones dark only). */
  viewports?: readonly Viewport[];
  /** The address after ADMIN_PATH (default: the demo scenario and the hash). */
  path?: string;
  /** The window only, not the whole page (a sheet or menu over the page; default: the whole page). */
  windowOnly?: boolean;
}

/** The Playwright surface used here (the package is loaded from NODE_PATH at run time). */
interface Page {
  goto(url: string): Promise<unknown>;
  touchscreen: { tap(x: number, y: number): Promise<void> };
  waitForLoadState(state: 'networkidle'): Promise<void>;
  mouse: {
    click(x: number, y: number): Promise<void>;
  };
  locator(selector: string): { click(): Promise<void>; hover(): Promise<void> };
  waitForSelector(selector: string): Promise<unknown>;
  waitForFunction(fn: string, arg: undefined, options: { timeout: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: string | (() => T)): Promise<T>;
  screenshot(options: { path: string; fullPage: boolean }): Promise<unknown>;
  screenshot(options: { clip: Rect }): Promise<Buffer>;
  getByRole(
    role: string,
    options: { name: string | RegExp },
  ): { click(): Promise<void>; fill(value: string): Promise<void> };
  keyboard: { press(key: string): Promise<void> };
  close(): Promise<void>;
}

/** A Chrome DevTools Protocol session (real touch events). */
interface Cdp {
  send(method: string, params: object): Promise<unknown>;
}

const openInvite = async (page: Page) => {
  await page.getByRole('button', { name: 'Invite members' }).click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  await page.waitForSelector('dialog[open] [data-slot="qr-code"] svg');
};
/** Sign-in's second step: an email sent, the code field showing. */
const codeStep = async (page: Page) => {
  await page.getByRole('textbox', { name: signInCopy.email }).fill('dale@example.com');
  await page.getByRole('button', { name: signInCopy.sendCode }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
};
/** My club's map box (the club view's ClubMap). */
const CLUB_MAP = `${slot('clubView')} ${slot('map')}`;
/** The ground: the picture that takes the keys and the wheel, with its zoom and settled state. */
const GROUND = slot('ground');
/** A stand a tap opens (not an editor's draft). */
const STAND_BUTTON = `${slot('stand')}[role="button"]`;
/** An open sheet (packages/ui Sheet on the native dialog): a stand's details, phones' Layers. */
const OPEN_SHEET = 'dialog[open][data-slot="sheet-content"]';
/**
 * The map chrome measured over My club's map: the pill (or the editor's), its conditions card,
 * the right edge's icon group and its note, Layers, Find your land or Search, the sheet, the
 * footer line and each legend chip of a layer on (public land's).
 */
const CHROME = [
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
/** Chrome comes back once the map has been still this long (mapChrome.autoHide). */
const settle = (page: Page) => page.waitForTimeout(mapChrome.autoHide.idleMs + 250);
/** My club's map and every visible piece of chrome over it, in page px. */
const chromeRects = (page: Page) =>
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
const openLayers = async (page: Page) => {
  await page.getByRole('button', { name: 'Layers' }).click();
  await page.waitForSelector(slot('layers'));
};
/** Opens Search for a place from the icon stack. */
const openSearch = async (page: Page) => {
  await page.getByRole('button', { name: SEARCH_CONTROL }).click();
  await page.waitForSelector(slot('placeSearch'));
};
/**
 * Closes Layers from the keyboard (Esc), then, once its focus has come back to the Layers button
 * (with its ring and tooltip, as Esc should), takes it off, so the shot shows neither.
 */
const closeLayersQuietly = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await page.evaluate(`document.activeElement.blur()`);
  await page.waitForTimeout(250);
};
/** Picks a style in Layers by its name (the shared MAP_STYLES' label), then closes Layers. */
const chooseStyle = (label: string) => async (page: Page) => {
  await openLayers(page);
  // The thumbnail's label (its radio is visually hidden under it), as a pointer picks it.
  await page.locator(`${slot('layers')} label:has-text("${label}")`).click();
  await closeLayersQuietly(page);
};
/** Switches the basemap to Topo (the property line's stronger stroke), then closes Layers. */
const topo = chooseStyle('Topo');
/** Turns public land on from Layers, then closes it: its legend chip shows, folded. */
const publicLandOn = async (page: Page) => {
  await openLayers(page);
  await page.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label }).click();
  await closeLayersQuietly(page);
  await page.waitForSelector(slot('legend'));
};
/**
 * Red light with its legend's head on the map and Layers open: every surface floating over the
 * map at once (UI Director's ruling, 2026-12-11).
 */
const redLightLayersOpen = async (page: Page) => {
  await chooseStyle(mapStyleEntry('redLight').label)(page);
  await publicLandOn(page);
  await openLayers(page);
};

/**
 * Phones on their side from Grok Bot's UAT of 2026-12-11 (runs 209-215), with touch: the side
 * sheet beside the map, the footer line beside it.
 */
const SIDE_CREDIT_VIEWPORTS: readonly Viewport[] = [
  { name: '667x375', width: 667, height: 375, touch: true },
  { name: '852x393', width: 852, height: 393, touch: true },
  { name: '734x343', width: 734, height: 343, touch: true },
];
/**
 * The footer's credit on one line inside the map, beside the side sheet: its words end inside
 * the map's right edge, and wherever it is not whole its info button is there, a 48 px target
 * inside the map (UAT 2026-12-11: the whole credit ran off the edge, cut after "Tile").
 */
const creditInsideMap: Shot['check'] = async (page, label, problems) => {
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

/** The shell's topbar and its sidebar beside the page (Shell.tsx, the kit's Sidebar). */
const SHELL_TOPBAR_SLOT = '[data-slot="shell-topbar"]';
const SHELL_SIDEBAR_SLOT = '[data-slot="sidebar"]';

/**
 * The surfaces over and beside the map: the stack, the pill, the sheet, a legend, Layers, Search
 * for a place, the desktop's side panel (Today) and the phone's tab bar under it (UI Director's
 * review of #370, 2026-12-11), a tooltip open, and the shell's topbar and sidebar beside it (the
 * review of #371, the same day).
 */
const FLOATING_SURFACES = [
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
const MAP_FRAME = '[data-slot="sidebar-inset"], [data-slot="sidebar-wrapper"]';

/**
 * On Night Scout the shell round the map (the topbar, the sidebar, the inset and its wrapper) is
 * the dark theme's: no near-white fill under it, whatever the page's theme (UI Director's review
 * of #371, 2026-12-11: a white topbar slab over the dark map). A transparent part is read through
 * to the fill it shows.
 */
const nightShell: Shot['check'] = async (page, label, problems) => {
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
const redLightSurfaces: Shot['check'] = async (page, label, problems) => {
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
const SEARCH_CLEAR_ROOM = 32;

/**
 * Every colour drawn in `clip` of the window, as `#RRGGBB`: the screenshot decoded in the page (a
 * blob, no address, so the page's CSP is untouched).
 */
async function pixelsIn(page: Page, clip: Rect): Promise<string[]> {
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

/** Red light with a place typed in Search for a place: its clear icon showing. */
const redLightTypedSearch = async (page: Page) => {
  await chooseStyle(mapStyleEntry('redLight').label)(page);
  await openSearch(page);
  await page.getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field }).fill('Cass County');
};

/** The icon stack's Layers button hovered on a night style: its tooltip open. */
const stackTooltipOn = (id: 'nightScout' | 'redLight') => async (page: Page) => {
  await chooseStyle(mapStyleEntry(id).label)(page);
  await page.locator(`${slot('controls')} button[aria-label="Layers"]`).hover();
  await page.waitForSelector('[data-slot="tooltip-content"]');
  await page.waitForTimeout(250);
};

/**
 * A tooltip over a night style is that style's dark surface with light (or red) words: never a
 * near-white slab (UI Director's review of #370, 2026-12-11: Night Scout's was #ECEEEC).
 */
const nightTooltip: Shot['check'] = async (page, label, problems) => {
  const fill = await page.evaluate<string>(
    `getComputedStyle(document.querySelector('[data-slot="tooltip-content"]')).backgroundColor`,
  );
  if (colorsIn(fill).some(isNearWhite)) problems.push(`${label}: the tooltip is ${fill}`);
};

/** Public land on with its legend chip opened to every class. */
const publicLandLegendOpen = async (page: Page) => {
  await publicLandOn(page);
  await page.locator(`${slot('legend')} button[aria-expanded="false"]`).click();
  await page.waitForTimeout(250);
};
/** Drops the pill's conditions card (a popover under it, on every layout). */
const openPill = async (page: Page) => {
  await page.getByRole('button', { name: /^Today at the property/ }).click();
  await page.waitForSelector(slot('conditions'));
};
/** Raises the sheet to half with its handle's button. */
const sheetHalf = async (page: Page) => {
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.waitForTimeout(300);
};
/** Raises the sheet to full, where it covers the map and the map's chrome hides. */
const sheetFull = async (page: Page) => {
  await sheetHalf(page);
  await sheetHalf(page);
};
/** Moves the map from the keyboard (+ zooms in), then waits for the chrome to come back. */
const keys = async (page: Page, ...pressed: string[]) => {
  await page.evaluate(`document.querySelector('${GROUND}').focus()`);
  for (const key of pressed) await page.keyboard.press(key);
  await settle(page);
};
/**
 * My club with Big Oak Ladder's details open (the side panel; a bottom sheet on phones), opened
 * as a finger would (tapStand).
 */
const openStand = async (page: Page) => {
  await tapStand(page, 'Big Oak Ladder');
  await page.waitForSelector(`${OPEN_SHEET} ${slot('standFact')}`);
  await page.waitForTimeout(250);
};
/**
 * The map has drawn the view a row selected (or an editor) asked for: ClubMap moves to a fit or
 * focus in an effect, a task after the render that shows the selection, and says so with
 * `data-settled`. Until then a stand measured is where the map is about to move it from.
 */
const mapSettled = (page: Page) => page.waitForSelector(`${GROUND}[data-settled="true"]`);
/**
 * A tap on the middle of a stand's marker, which must land on a stand (never the chrome or a
 * name); where stands share the spot at this zoom it asks which stand (StandPicker): its row.
 */
const tapStand = async (page: Page, stand: string) => {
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
const zooms = (page: Page) =>
  page.evaluate<{ map: number; page: number }>(
    `({ map: Number(document.querySelector('${GROUND}').dataset.zoom), page: visualViewport.scale })`,
  );
/** The middle of a stand's 48 px target, in page px. */
const standAt = (page: Page, stand: string) =>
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
const zoomToNames = async (page: Page) => {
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
 * Names never get in a stand's way (docs/DESIGN.md "Map chrome" 8): no zone name is the top
 * element at a stand's middle, so a tap there is the stand's, and no stand marker covers an
 * zone name, so a name that shows can be read.
 */
const labelChecks = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => {
      const out = [];
      const stands = [...document.querySelectorAll('${STAND_BUTTON}')];
      const name = (s) => s.getAttribute('aria-label').split(',')[0];
      for (const s of stands) {
        const r = s.querySelector('${slot('standHit')}').getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const top = document.elementFromPoint(x, y);
        if (top && top.closest('${slot('zoneButton')}')) out.push('a tap on ' + name(s) + ' lands on a zone name');
      }
      const boxes = stands.map((s) => [name(s), s.querySelector('${slot('standBox')}').getBoundingClientRect()]);
      for (const t of document.querySelectorAll('${slot('zoneLabel')}')) {
        const a = t.getBoundingClientRect();
        for (const [n, b] of boxes)
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
            out.push('the ' + n + ' marker covers "' + t.textContent + '"');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};
/**
 * My club zoomed out until stands share a spot, then a tap on Big Oak Ladder's middle: the
 * StandPicker asks which stand.
 */
const openPicker = async (page: Page) => {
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
const editStand = async (page: Page) => {
  await openStand(page);
  await page.getByRole('button', { name: 'Edit stand' }).click();
  await page.waitForSelector(slot('standDraft'));
};
/**
 * My club with a zone open in the zone editor: a real click on its name where the map shows
 * it (from zoom 15, clear of every stand), else Edit in the list.
 */
const editZone = async (page: Page) => {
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
const editZoneFromRow = (zone: string) => async (page: Page) => {
  if (await page.evaluate<boolean>(`!!document.querySelector('${slot('sheet')}')`))
    await sheetHalf(page);
  await page.getByRole('button', { name: `Edit ${zone}` }).click();
  await page.waitForSelector(slot('drawCorner'));
  await settle(page);
};
/** The club switcher (beside the sidebar), or the More sheet that holds the club on a phone. */
const openClubSwitcher = async (page: Page) => {
  if (await tabBarShown(page)) return openMore(page);
  await page.getByRole('button', { name: /Club:/ }).click();
  await page.waitForTimeout(250);
};
/** My club with a new stand being placed (the "+" menu beside Stands and zones, Add stand). */
const addStand = async (page: Page) => {
  await placesMenu(page, 'Add stand');
  await page.waitForSelector(slot('drawCross'));
  await settle(page);
};
/**
 * Picks `item` from the "+ Add" menu beside Stands and zones (in the panel, or the sheet at its
 * peek, where the button may be below the fold): focused and opened from the keyboard, as the
 * DropdownMenu opens on a key or a press, never a synthetic click.
 */
const placesMenu = async (page: Page, item: string) => {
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
const editLine = async (page: Page) => {
  await page.evaluate(
    `document.querySelector('[aria-label^=${JSON.stringify(EDIT_MENU.edit(SAMPLE_PROPERTY.name))}]').click()`,
  );
  await page.waitForSelector(slot('drawCorner'));
  await settle(page);
};
/** The map's zoom (the ground's data-zoom) and the page's own pinch zoom. */
/**
 * Real touch on My club (CDP touch events, as a phone sends them): a pinch with one finger on a
 * stand and one beside it, then a double tap on open ground. The map zooms in each time; the page
 * never zooms and no stand opens. The double tap's two taps carry their own event times, a
 * finger's quick double tap apart (DOUBLE_TAP_GAP_MS, half mapChrome.gestures.doubleTapMs):
 * timed by the clock between two round trips to the browser, they were as far apart as a big
 * page took to draw the first tap (400 ms at 768 px), which is no double tap at all. Each zoom is
 * read once the map has moved, or after ZOOM_WAIT_MS if it never does.
 */
async function touchChecks(page: Page, cdp: Cdp, label: string, problems: string[]) {
  const at = await page.evaluate<{ stand: [number, number]; ground: [number, number] }>(
    `(() => {
      const s = document.querySelector('${STAND_BUTTON} ${slot('standHit')}').getBoundingClientRect();
      const m = document.querySelector('${CLUB_MAP}').getBoundingClientRect();
      return { stand: [s.left + s.width / 2, s.top + s.height / 2], ground: [m.left + 24, m.top + m.height * 0.45] };
    })()`,
  );
  const touch = (
    type: string,
    points: readonly (readonly [number, number])[],
    /** The event's time, seconds since the epoch (CDP's), else when it is sent. */
    timestamp?: number,
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      ...(timestamp === undefined ? {} : { timestamp }),
    });
  /** The map's zoom once it is no longer `from` (or after ZOOM_WAIT_MS, unchanged). */
  const zoomedFrom = async (from: number) => {
    await page
      .waitForFunction(
        `Number(document.querySelector('${GROUND}').dataset.zoom) !== ${from}`,
        undefined,
        { timeout: ZOOM_WAIT_MS },
      )
      .catch(() => undefined);
    return zooms(page);
  };
  const [x, y] = at.stand;
  const before = await zooms(page);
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
  const pinched = await zoomedFrom(before.map);
  const opened = await page.evaluate<boolean>(`!!document.querySelector('${OPEN_SHEET}')`);
  const t0 = Date.now() / 1000;
  const gap = DOUBLE_TAP_GAP_MS / 1000;
  for (const start of [t0, t0 + gap]) {
    await touch('touchStart', [at.ground], start);
    await touch('touchEnd', [], start + TAP_HOLD_MS / 1000);
  }
  const tapped = await zoomedFrom(pinched.map);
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
const touchReport: string[] = [];
/** A finger's quick double tap: the second tap half the map's double tap window after the first. */
const DOUBLE_TAP_GAP_MS = mapChrome.gestures.doubleTapMs / 2;
/** How long each tap's finger stays down. */
const TAP_HOLD_MS = 40;
/** The longest a gesture's zoom is waited for. */
const ZOOM_WAIT_MS = 2000;

/** Boxes in page px, from the page. */
interface PageBox {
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
const BOX_JS = `const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const drawn = (map, attr) => { const g = map?.querySelector('${slot('ground')}'); const v = g?.getAttribute(attr); if (!v) return null;
    const [l, t, r, b] = v.split(' ').map(Number); const m = g.getBoundingClientRect();
    return { left: m.left + l, top: m.top + t, right: m.left + r, bottom: m.top + b }; };
  const meets = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;`;
const fillReport: string[] = [];

/**
 * An editor opened (UAT 11-28, 12-02): the property (a zone's editor: the zone) fills the map left open (beside a side sheet, or
 * above a bottom sheet, under the pill, above the footer line's row: #368 keeps the corner handles
 * off the scale bar and credit), less the editor's padding (EDIT_PADDING) all round: at
 * least 95% of that width or height, and inside it. No two corner handles overlap.
 */
const fillsOpenMap = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<{ open: PageBox; line: PageBox | null; dots: PageBox[] }>(
    `(() => { ${BOX_JS}
      const map = box(document.querySelector('${CLUB_MAP}'));
      const open = { ...map };
      const sheet = document.querySelector('${slot('sheet')}');
      // The footer line's row (FOOTER_ROW: scale bar and credit) sits on the map's bottom, or rides
      // a bottom sheet's top: an editor keeps its pad above it as below the pill (#368,
      // openMapInsets' handles), so the open map ends at the row's top.
      let floor = map.bottom;
      if (sheet) { const s = box(sheet);
        if (s.right < map.right - 1) open.left = Math.max(open.left, s.right); else floor = Math.min(floor, s.top); }
      open.bottom = Math.min(open.bottom, floor - ${FOOTER_ROW});
      const pill = document.querySelector('${slot('pill')}, ${slot('editPill')}');
      if (pill) { const p = box(pill); if (p.right > open.left && p.left < open.right) open.top = Math.max(open.top, p.bottom); }
      // The shape being edited (its corners' middles: a zone, or the line), else the property line.
      const corners = [...document.querySelectorAll('${slot('drawDot')}')].map(box)
        .map((d) => { const x = (d.left + d.right) / 2, y = (d.top + d.bottom) / 2; return { left: x, right: x, top: y, bottom: y }; });
      const drawnLine = drawn(document.querySelector('${CLUB_MAP}'), 'data-line');
      const lines = corners.length ? corners : drawnLine ? [drawnLine] : [];
      const line = lines.length ? { left: Math.min(...lines.map((l) => l.left)), top: Math.min(...lines.map((l) => l.top)),
        right: Math.max(...lines.map((l) => l.right)), bottom: Math.max(...lines.map((l) => l.bottom)) } : null;
      return { open, line, dots: [...document.querySelectorAll('${slot('drawDot')}')].map(box) };
    })()`,
  );
  const { open, line, dots } = found;
  if (!line) return void problems.push(`${label}: no property line on the map`);
  const share = Math.max(
    (line.right - line.left) / (open.right - open.left - 2 * EDIT_PADDING),
    (line.bottom - line.top) / (open.bottom - open.top - 2 * EDIT_PADDING),
  );
  // A small zone on a big map stops at the deepest zoom (VIEW_ZOOM.max): as large as it goes.
  const deepest = Number(await page.evaluate<string>(ZOOM_JS)) >= VIEW_ZOOM.max - 1e-6;
  fillReport.push(
    `${label}: the property is ${Math.round(line.right - line.left)} x ${Math.round(line.bottom - line.top)} px, ${Math.round(share * 100)}% of the open map inside its padding (${Math.round(open.right - open.left)} x ${Math.round(open.bottom - open.top)})${deepest ? ', at the deepest zoom' : ''}`,
  );
  if (share < 0.95 && !deepest)
    problems.push(`${label}: the property fills only ${Math.round(share * 100)}% of the open map`);
  const slack = 4; // the line's own stroke
  if (
    line.left < open.left - slack ||
    line.right > open.right + slack ||
    line.top < open.top - slack ||
    line.bottom > open.bottom + slack
  )
    problems.push(`${label}: the property runs under the chrome ${JSON.stringify({ line, open })}`);
  for (const [i, a] of dots.entries())
    for (const b of dots.slice(i + 1))
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
        problems.push(`${label}: two corner handles overlap`);
};

/**
 * Layers (UAT 11-28): the popover lies inside the map and off the sheet (on a phone, a short
 * sheet: inside the window), and the Club zones switch is whole, on screen and on top once Layers
 * is scrolled to it (the catalog's rows run past its height, and it scrolls). Every basemap
 * thumbnail and every switch sits whole inside the panel's width (UI Director 12-06: at 1280 the
 * toggles and the Aerial tile were cut off on the right). Fit property is a map control, not in
 * Layers. The switch is found by its name.
 */
const layersInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const panel = document.querySelector('${slot('layers')}');
      if (!panel) return ['Layers is not open'];
      const asSheet = panel.matches('dialog');
      const map = asSheet ? view : box(document.querySelector('${CLUB_MAP}'));
      const p = box(panel);
      if (!inside(p, map)) out.push('the Layers panel runs off the map ' + JSON.stringify({ p, map }));
      const sheet = document.querySelector('${slot('sheet')}');
      if (sheet && !asSheet && meets(p, box(sheet))) out.push('the sheet covers the Layers panel');
      if ([...panel.querySelectorAll('button')].some((b) => b.textContent.trim() === ${JSON.stringify(APP_LABELS.fitProperty)}))
        out.push('Fit property is in Layers, not on the map controls');
      if (!document.querySelector('${slot('controls')} [aria-label=${JSON.stringify(APP_LABELS.fitProperty)}]'))
        out.push('Fit property is missing from the map controls');
      for (const el of panel.querySelectorAll('${slot('basemapThumb')}, [role="switch"]')) {
        const b = box(el);
        if (b.left < p.left - 0.5 || b.right > p.right + 0.5)
          out.push('cut off on the side of Layers: ' + (el.getAttribute('aria-label') || 'a basemap thumbnail') + ' ' + JSON.stringify({ b, p }));
      }
      const zones = panel.querySelector('[role="switch"][aria-label=${JSON.stringify(OVERLAY_LAYERS.areas.label)}]');
      // Where Layers scrolls, put back once measured (the shot shows it as it opened).
      const scrolls = [panel, ...panel.querySelectorAll('*')].map((el) => [el, el.scrollTop]);
      for (const [name, el] of [['the Club zones switch', zones]]) {
        if (!el) { out.push(name + ' is missing'); continue; }
        el.scrollIntoView({ block: 'nearest' });
        const b = box(el);
        if (!inside(b, map) || !inside(b, view)) out.push(name + ' is cut off ' + JSON.stringify(b));
        const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        if (!hit || !el.contains(hit)) out.push(name + ' is under something');
      }
      for (const [el, top] of scrolls) el.scrollTop = top;
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/** The pill's card (UI Director 11-29): every label and time whole on one line, on the map. */
const pillCardOneLine = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const card = document.querySelector('${slot('conditions')}');
      if (!card) return ['the card is not open'];
      if (!inside(box(card), box(document.querySelector('${CLUB_MAP}')))) out.push('the card runs off the map');
      for (const el of card.querySelectorAll('li > span'))
        if (el.scrollWidth > el.clientWidth + 1 || el.getClientRects().length > 1)
          out.push('"' + el.textContent + '" does not fit on one line');
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/**
 * The pill's card open (UAT 12-02): Layers and Find me stay on top and in reach, the card to the
 * stack's left, as the app's is.
 */
const stackReachable = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const card = document.querySelector('${slot('conditions')}');
      for (const name of ['Layers', 'Find me']) {
        const el = document.querySelector('${slot('controls')} [aria-label="' + name + '"]');
        if (!el) { out.push(name + ' is missing'); continue; }
        const b = box(el);
        if (card && meets(box(card), b)) out.push('the card covers ' + name);
        const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        if (!hit || !el.contains(hit)) out.push(name + ' is under something');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};
/** Every check of the open pill card. */
const pillCardChecks = async (page: Page, label: string, problems: string[]) => {
  await pillCardOneLine(page, label, problems);
  await stackReachable(page, label, problems);
};

/** Show more while placing a stand (UAT 11-28): the panel's top, Stand name and Type in sight. */
const standFieldsInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const body = document.querySelector('${slot('sheetBody')}');
      if (!body) return out; // a desktop: the fields are in the panel
      if (body.scrollTop > 0) out.push('the sheet opened scrolled down by ' + body.scrollTop + 'px');
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (const name of ['Stand name', 'Type']) {
        const el = [...body.querySelectorAll('${slot('drawFields')} label')].find((l) => l.textContent.trim().startsWith(name));
        if (!el) { out.push(name + ' is missing'); continue; }
        const b = box(el);
        if (!inside(b, box(body)) || !inside(b, view)) out.push('the "' + name + '" label is out of sight');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/** The map's zoom, kept on the page before an act moves the sheet. */
const ZOOM_JS = `document.querySelector('${GROUND}').dataset.zoom`;
/** Raises the sheet to half, noting the map's zoom first (sheetKeepsView compares). */
const sheetHalfFrom = async (page: Page) => {
  await page.evaluate(`window.__zoom = ${ZOOM_JS}`);
  await sheetHalf(page);
};
/** The sheet rose (UAT 11-28): the map kept its view, never zooming out. */
const sheetKeepsView = async (page: Page, label: string, problems: string[]) => {
  const [before, after] = await page.evaluate<[string, string]>(`[window.__zoom, ${ZOOM_JS}]`);
  if (before !== after)
    problems.push(`${label}: raising the sheet moved the map (zoom ${before} → ${after})`);
};

/**
 * 3D (the UI Director's MapLibre brief, item 4): Cheaha, Alabama's high point, as the reference
 * renders, where the browser says it is for the 3D shots.
 */
const AT_CHEAHA = { latitude: 33.4853, longitude: -85.8086 };
/** Does `move`, then waits for every tile of the ground's new view (MAP_SLOTS.basemap's `data-idle`). */
const drawnAfter = async (page: Page, move: () => Promise<unknown>) => {
  await page.evaluate(`delete document.querySelector('${slot('basemap')}').dataset.idle`);
  await move();
  await page.waitForLoadState('networkidle');
  await page.waitForSelector(GROUND_DRAWN);
};
/** Find me (at Cheaha), one level closer (MapLibre's zoom 14, the reference's), all drawn. */
const atCheaha = async (page: Page) => {
  await drawnAfter(page, () => page.getByRole('button', { name: 'Find me' }).click());
  await drawnAfter(page, () => keys(page, '+'));
  await page.evaluate(`document.activeElement.blur()`);
  await settle(page);
};
/** One tap on 3D, then the tilted ground drawn (reduced motion: the tilt lands at once). */
const tilt3d = async (page: Page) => {
  await drawnAfter(page, () => page.getByRole('button', { name: TILT_CONTROL }).click());
  await page.waitForSelector(`${slot('basemap')}[data-tilted="on"]`);
  await page.evaluate(`document.activeElement.blur()`);
  await settle(page);
};
/** The 3D shots: a 1280 desktop and a 390 phone, dark and daylight (the chrome and credit differ). */
const TILT_VIEWPORTS: readonly Viewport[] = [VIEWPORTS[0]!, CLUB_VIEWPORTS[2]!];
const TILT_ONLY = [
  [1280, 'dark'],
  [1280, 'light'],
  [390, 'dark'],
  [390, 'light'],
] as const;

/** The middle of the sample property: where "My location" puts the browser for the draw shot. */
const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
const AT_THE_PROPERTY = { latitude: (south + north) / 2, longitude: (west + east) / 2 };
/**
 * My club with no property yet: Find me (the browser is at the property), one level
 * closer, Add property (Stands and zones, in the panel or the sheet), then four corners
 * tapped in the open map between the pill and the footer line.
 */
const drawLine = async (page: Page) => {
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
/** Stands and zones' two panes: the tables (stacked rows on a phone) and the map. */
const PLACES_LIST = '[data-slot="places-list"]';
const PLACES_MAP = '[data-slot="places-map"]';
/** A stand's or zone's name in its row: the button that selects it. */
const placeRow = (name: string) => `${PLACES_LIST} button[aria-pressed]:has-text("${name}")`;
/**
 * Stands and zones with Field Blind's row selected: its marker must turn selected and show its
 * name (the map's own label); then a tap on Big Oak Ladder's marker must select its row.
 */
const linkStand = async (page: Page) => {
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
const pickZoneRow = async (page: Page) => {
  await page.locator(placeRow('Creek Bottom')).click();
  await mapSettled(page);
  await settle(page);
};
const standsReport: string[] = [];
/**
 * The Stands page's map and list (UAT 12-02): on a phone on its side the map is beside the list
 * (not a 137 px band) and runs the height between the bars; the property fills the map.
 */
const standsLayout = async (page: Page, label: string, problems: string[]) => {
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
const STANDS_FILL = 0.6;
/** The selected row (UAT 12-02): whole in the window, and clear of a sticky map band over it. */
const rowInView = async (page: Page, label: string, problems: string[]) => {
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
const standSelected = async (page: Page, label: string, problems: string[]) => {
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
const zoneSelected = async (page: Page, label: string, problems: string[]) => {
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
/** Map packs with the build Dialog open: the basemap and its estimate. */
const openBuild = async (page: Page) => {
  await page.getByRole('button', { name: 'Build map pack' }).click();
  await page.waitForSelector('dialog[open] [data-slot="fact-list"]');
};
/** Map packs right after Start building: the new pack building, Build map pack off. */
const buildPack = async (page: Page) => {
  await openBuild(page);
  await page.getByRole('button', { name: 'Start building' }).click();
  await page.waitForSelector('[data-slot="badge"]:has-text("Being built")');
  const off = await page.evaluate<boolean>(
    `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Build map pack')).disabled`,
  );
  if (!off) throw new Error('Build map pack is still on while a pack is being built');
};
/** Harvests with a custom range picked: the two date fields after the season preset. */
const customRange = async (page: Page) => {
  await page.evaluate(
    `(() => { const s = [...document.querySelectorAll('label')].find((l) => l.textContent === 'Season').control; s.value = 'custom'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );
  await page.waitForSelector('input[type="date"]');
};
/** True when the phone's tab bar shows (the account and the club are then in its More sheet). */
const tabBarShown = (page: Page) =>
  page.evaluate<boolean>(
    `!!document.querySelector('[data-slot="shell-tab-bar"]')?.getClientRects().length`,
  );
/** The account menu (beside the sidebar), or the More sheet that holds the account on a phone. */
const openAccount = async (page: Page) => {
  if (await tabBarShown(page)) return openMore(page);
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.waitForTimeout(250);
};

/**
 * What the touch checks press: the shell's links, buttons and fields (sidebar, topbar, tab bar,
 * sign-in) and the page's own in the inset (fields, selects, row links, chips: UI review
 * 2026-12-09, second pass).
 */
const SHELL_CHROME = ['sidebar', 'shell-topbar', 'shell-tab-bar', 'sign-in', 'sidebar-inset']
  .map((slot) => `[data-slot="${slot}"]`)
  .join(', ');
const controlReport: string[] = [];
/**
 * The redesign's sizes (spec 3), measured: every UI kit Button its drawn height (a default one
 * 36 on a desktop, 48 on touch: `webControlSize`), and on touch every control of the shell and
 * the page takes a tap anywhere in the 48 x 48 square around its centre (its own hit area, never
 * a neighbour's).
 */
const controlSizes = async (page: Page, label: string, problems: string[]) => {
  const touch = await page.evaluate<boolean>(`matchMedia(${JSON.stringify(TOUCH_MEDIA)}).matches`);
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
  // The 48 hit area grows wherever the kit draws its touch sizes (the kit's `hit`, TOUCH_MEDIA).
  if (!touch) return;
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
};
const adminReport: string[] = [];
/**
 * The admin pages on the kit (redesign phase 3, spec 6.6): every Button its drawn height
 * (controlSizes); with the phone's tab bar, every DataTable stacked into rows 48 or taller (no
 * table to scroll sideways); and no words under 13 px anywhere on the page.
 */
const adminChecks = async (page: Page, label: string, problems: string[]) => {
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
/**
 * Every row's Actions button is whole inside the tables' pane, as the page opens (no sideways
 * scroll to reach it), and the tab bar, where there is one, is no wider than the window.
 */
const rowActionsInView = async (page: Page, label: string, problems: string[]) => {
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
const andAdmin =
  (check: NonNullable<Shot['check']>): NonNullable<Shot['check']> =>
  async (page, label, problems) => {
    await check(page, label, problems);
    await adminChecks(page, label, problems);
  };
/** Desktop windows the sign-in map pane is checked at (spec 6.3: the map shows from 1024 wide). */
const SIGN_IN_MAP_VIEWPORTS: readonly Viewport[] = [
  { name: '1024', width: 1024, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
];
const paneReport: string[] = [];
/** MapLibre's ground, every tile of its view loaded (MAP_SLOTS.basemap's `data-idle`). */
const GROUND_DRAWN = `${slot('basemap')}[data-idle] canvas`;
/**
 * The sign-in map pane (spec 6.3) is aerial edge to edge: every point of the rounded inset, on an
 * 8 px grid, lies on MapLibre's drawn ground (no plain ground showing), and the property is whole
 * inside it.
 */
/**
 * My club's cold-load placeholder (UI review 2026-12-09): the map in its stored style's own ground
 * (never the skeleton's grey), the sheet's peek with its header row at the view's foot on a phone,
 * or the side panel's Needs you rows beside the map on a desktop; none wider than the window.
 */
const clubSkeleton = async (page: Page, label: string, problems: string[]) => {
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

const mapPaneCovered = async (page: Page, label: string, problems: string[]) => {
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

/** The phone's More sheet (the tab bar's last tab). */
const openMore = async (page: Page) => {
  await page.getByRole('button', { name: /^More/ }).click();
  await page.waitForTimeout(250);
};
/** The sidebar folded to its icon rail (Ctrl+B). */
const collapse = async (page: Page) => {
  await page.keyboard.press('Control+b');
  await page.waitForTimeout(300);
};
/** The UI kit's primitives in the shell's review: a default Button among them. */
const UI_KIT = { path: UI_KIT_HASH, ready: '[data-slot="button"]' };
/** The shell review's two phones, upright and on its side: the More sheet is in their tab bar. */
const SHELL_PHONES = SHELL_VIEWPORTS.filter((v) => ['375', '851x393'].includes(v.name));

/**
 * States that only tablets and phones have (the sheet): CLUB_VIEWPORTS under the desktop width,
 * both themes (on its side the sheet is a side sheet).
 */
const PHONES = CLUB_VIEWPORTS.filter((v) => v.width < breakpoints.desktop).flatMap((v) =>
  (Object.keys(THEMES) as (keyof typeof THEMES)[]).map((t) => [v.width, t] as const),
);

/** Extra states: desktop dark only, or that plus the phone in daylight. */
const ONCE = [[1280, 'dark']] as const;
const ONCE_EACH = [
  [1280, 'dark'],
  [390, 'light'],
] as const;

/** The footer's map-style shots: 1280 and the 375 SE, in both themes. */
const FOOTER_DESKTOP = [
  [1280, 'dark'],
  [1280, 'light'],
] as const;
const FOOTER_EACH = [...FOOTER_DESKTOP, [375, 'dark'], [375, 'light']] as const;

/** Leave club and Delete club (job A21): the desktop and the SE upright, both themes. */
const CLUB_END_VIEWPORTS: readonly Viewport[] = [SHELL_VIEWPORTS[0]!, SHELL_VIEWPORTS[2]!];
/** Presses a Danger zone button on Club settings; `typeName` types the club's name to confirm. */
const pressDanger =
  (action: string, typeName = false) =>
  async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: action }).click();
    await page.waitForTimeout(250);
    if (typeName) {
      const name = sampleClubRecords().club.name;
      await page.getByRole('textbox', { name: DELETE_CLUB.typeLabel(name) }).fill(name);
      await page.waitForTimeout(100);
    }
  };
const clubEnd = (
  name: string,
  scenario: DemoScenario,
  act?: (page: Page) => Promise<void>,
): Shot => ({
  name,
  scenario,
  hash: '#/settings',
  viewports: CLUB_END_VIEWPORTS,
  check: adminChecks,
  ...(act ? { act, windowOnly: true } : {}),
});

/** Opens the club switcher (job A19): its menu beside the sidebar, or the phone's More sheet. */
const openClubs = async (page: Page): Promise<'button' | 'menuitem'> => {
  if (await page.evaluate<boolean>(`matchMedia(${JSON.stringify(TAB_BAR_MEDIA)}).matches`)) {
    await openMore(page);
    return 'button';
  }
  await page.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}:`) }).click();
  await page.waitForTimeout(250);
  return 'menuitem';
};
/** Create another club from the switcher: My club's create form. */
const createAnother = async (page: Page): Promise<void> => {
  const role = await openClubs(page);
  await page.getByRole(role, { name: CLUB_SWITCHER.createAnother }).click();
  await page.waitForTimeout(400);
};
/** Switch clubs or create another club (job A19): the desktop and the SE upright, both themes. */
const clubSwitch = (
  name: string,
  scenario: DemoScenario,
  act: (page: Page) => Promise<unknown>,
): Shot => ({
  name,
  scenario,
  hash: '#/settings',
  viewports: CLUB_END_VIEWPORTS,
  check: adminChecks,
  act: async (page) => void (await act(page)),
  windowOnly: true,
});

const ALL_SHOTS: readonly Shot[] = [
  // The shell and sign-in (redesign 1b): every SHELL_VIEWPORTS size, both themes, measured.
  ...(
    [
      { name: 'signin', scenario: 'signedOut', hash: '' },
      { name: 'signin-code', scenario: 'signedOut', hash: '', act: codeStep },
      { name: 'shell-my-club', scenario: 'trial', hash: '#/club' },
      { name: 'shell-roster', scenario: 'trial', hash: '#/roster' },
      { name: 'shell-stands', scenario: 'trial', hash: '#/stands' },
      { name: 'shell-billing', scenario: 'trial', hash: '#/billing' },
      { name: 'shell-account', scenario: 'active', hash: '#/roster', act: openAccount },
      { name: 'shell-switcher', scenario: 'active', hash: '#/roster', act: openClubSwitcher },
      // Club settings (UI Director, 2026-12-11): the page, one column of cards.
      { name: 'shell-settings', scenario: 'active', hash: '#/settings' },
      { name: 'ui-kit', scenario: '', hash: '', ...UI_KIT },
    ] satisfies Shot[]
  ).map((shot) => ({
    ...shot,
    viewports: SHELL_VIEWPORTS,
    check: async (page: Page, label: string, problems: string[]) => {
      await controlSizes(page, label, problems);
      await mapPaneCovered(page, label, problems);
    },
    windowOnly: true,
  })),
  // The sign-in map pane at every desktop width: aerial edge to edge, the property framed.
  {
    name: 'signin-map',
    scenario: 'signedOut',
    hash: '',
    viewports: SIGN_IN_MAP_VIEWPORTS,
    check: mapPaneCovered,
    windowOnly: true,
  },
  {
    name: 'shell-more',
    scenario: 'active',
    hash: '#/roster',
    act: openMore,
    viewports: SHELL_PHONES,
    check: controlSizes,
    windowOnly: true,
  },
  {
    name: 'shell-rail',
    scenario: 'trial',
    hash: '#/roster',
    act: collapse,
    viewports: SHELL_VIEWPORTS.slice(0, 1),
    check: controlSizes,
    windowOnly: true,
  },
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
  // The footer line in the map style's picture whatever the page's theme: dark styles on a dark
  // backing and halo in daylight too (UI Director's review of #367, 2026-12-11).
  ...(
    [
      ['night-scout', 'nightScout', FOOTER_EACH],
      ['red-light', 'redLight', FOOTER_EACH],
      ['aerial', 'aerial', FOOTER_DESKTOP],
    ] as const
  ).map(([name, id, only]): Shot => ({
    name: `my-club-${name}`,
    scenario: 'trial',
    hash: '#/club',
    act: chooseStyle(mapStyleEntry(id).label),
    only,
    ...(id === 'redLight' ? { check: redLightSurfaces } : {}),
    ...(id === 'nightScout' ? { check: nightShell } : {}),
  })),
  // Red light with a place typed: the search field's clear icon in its reds (UI Director's review
  // of #370, 2026-12-11).
  {
    name: 'my-club-red-light-search',
    scenario: 'trial',
    hash: '#/club',
    act: redLightTypedSearch,
    only: FOOTER_EACH,
    check: redLightSurfaces,
  },
  // The icon stack's tooltip on the night styles: their dark surface, never a light slab (the same).
  {
    name: 'my-club-night-scout-tooltip',
    scenario: 'trial',
    hash: '#/club',
    act: stackTooltipOn('nightScout'),
    only: FOOTER_DESKTOP,
    check: nightTooltip,
  },
  {
    name: 'my-club-red-light-tooltip',
    scenario: 'trial',
    hash: '#/club',
    act: stackTooltipOn('redLight'),
    only: FOOTER_DESKTOP,
    check: async (page, label, problems) => {
      await nightTooltip(page, label, problems);
      await redLightSurfaces(page, label, problems);
    },
  },
  // The whole shell round a night map (UI Director's review of #371, 2026-12-11): the sidebar, the
  // topbar, the inset and the panel in the style's theme at 1024 and 1280, both page themes; the
  // stand drawer on a phone, its rows scrolled into reach; Stands and zones keeps the page's.
  ...(
    [
      ['night-scout', 'nightScout'],
      ['red-light', 'redLight'],
    ] as const
  ).flatMap(([name, id]): Shot[] => {
    const check = id === 'redLight' ? redLightSurfaces : nightShell;
    return [
      {
        name: `my-club-${name}-shell`,
        scenario: 'trial',
        hash: '#/club',
        act: chooseStyle(mapStyleEntry(id).label),
        viewports: NIGHT_SHELL_VIEWPORTS,
        check,
      },
      {
        name: `my-club-${name}-stand`,
        scenario: 'trial',
        hash: '#/club',
        act: async (page) => {
          await chooseStyle(mapStyleEntry(id).label)(page);
          await openStand(page);
          await page.evaluate(
            `(() => { const d = document.querySelector('${OPEN_SHEET}'); for (const el of [d, ...d.querySelectorAll('*')]) if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; })()`,
          );
          await page.waitForTimeout(250);
        },
        viewports: [SHELL_VIEWPORTS[2]!],
        check,
      },
    ];
  }),
  {
    name: 'stands-red-light',
    scenario: 'trial',
    hash: '#/stands',
    act: async (page) => {
      await chooseStyle(mapStyleEntry('redLight').label)(page);
      await page.waitForTimeout(400);
    },
    viewports: [SHELL_VIEWPORTS[0]!],
    only: [[1280, 'light']],
    check: async (page, label, problems) => {
      const themed = await page.evaluate<string[]>(
        `[${JSON.stringify([SHELL_TOPBAR_SLOT, SHELL_SIDEBAR_SLOT, MAP_FRAME].join(', '))}].flatMap((s) => [...document.querySelectorAll(s)]).map((el) => el.closest('[data-theme]')?.getAttribute('data-theme') ?? '').filter((t) => t && t !== document.documentElement.getAttribute('data-theme'))`,
      );
      if (themed.length)
        problems.push(`${label}: the shell takes ${themed.join(', ')}, not the page's`);
    },
  },
  // Every surface over Red light at once, Layers open (UI Director's ruling, 2026-12-11).
  {
    name: 'my-club-red-light-layers',
    scenario: 'trial',
    hash: '#/club',
    act: redLightLayersOpen,
    only: FOOTER_EACH,
    check: redLightSurfaces,
  },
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
  { name: 'roster', scenario: 'trial', hash: '#/roster', check: adminChecks },
  { name: 'club-settings', scenario: 'trial', hash: '#/settings', check: adminChecks },
  // Job A21: the Danger zone for an admin and a member, each confirm, and each refusal.
  clubEnd('club-end-admin', 'canceled'),
  clubEnd('club-end-member', 'member'),
  clubEnd('club-end-leave', 'member', pressDanger(LEAVE_CLUB.action)),
  clubEnd('club-end-delete', 'canceled', pressDanger(DELETE_CLUB.action, true)),
  clubEnd('club-end-leave-alone', 'alone', pressDanger(LEAVE_CLUB.action)),
  clubEnd('club-end-delete-plan-on', 'trial', pressDanger(DELETE_CLUB.action)),
  // Job A19: the switcher with the account's clubs, Create another club's form, and the limit.
  clubSwitch('switch-clubs', 'clubs', openClubs),
  clubSwitch('switch-clubs-create', 'clubs', createAnother),
  clubSwitch('switch-clubs-limit', 'clubLimit', openClubs),
  {
    name: 'roster-invite',
    scenario: 'trial',
    hash: '#/roster',
    act: openInvite,
    check: adminChecks,
    windowOnly: true,
  },
  {
    name: 'roster-empty',
    scenario: 'alone',
    hash: '#/roster',
    only: ONCE_EACH,
    check: adminChecks,
  },
  // The club service never answers: the skeletons, past their 200 ms wait.
  { name: 'loading', scenario: 'loading', hash: '#/roster' },
  { name: 'loading-harvests', scenario: 'loading', hash: '#/harvests', only: ONCE_EACH },
  // UI review 2026-12-09: the cold load is the view as it lands, on both phones and a desktop.
  {
    name: 'loading-my-club',
    scenario: 'loading',
    hash: '#/club',
    ready: '[data-shape="map"]',
    only: [...ONCE_EACH, [375, 'dark']],
    check: clubSkeleton,
  },
  {
    name: 'loading-billing',
    scenario: 'loading',
    hash: '#/billing',
    ready: '[data-shape="billing"]',
    only: ONCE_EACH,
  },
  {
    name: 'loading-stands',
    scenario: 'loading',
    hash: '#/stands',
    ready: '[data-shape="places-cards"]',
    only: ONCE_EACH,
  },
  { name: 'stands', scenario: 'trial', hash: '#/stands', check: andAdmin(standsLayout) },
  {
    name: 'stands-selected',
    scenario: 'trial',
    hash: '#/stands',
    act: linkStand,
    check: andAdmin(standSelected),
  },
  {
    name: 'stands-zone',
    scenario: 'trial',
    hash: '#/stands',
    act: pickZoneRow,
    check: andAdmin(zoneSelected),
  },
  // UI review 2026-12-08: a zone's "Fix this zone" words wrap, so the page fits a 375 and a 390
  // phone (no sideways scroll, the tab bar the window's width) and every row's Actions show
  // whole in the tables' pane, unscrolled, at every My club size.
  {
    name: 'stands-zone-problem',
    scenario: 'zoneProblem',
    hash: '#/stands',
    viewports: CLUB_VIEWPORTS,
    check: andAdmin(rowActionsInView),
  },
  {
    name: 'stands-empty',
    scenario: 'noLine',
    hash: '#/stands',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'harvests', scenario: 'trial', hash: '#/harvests', check: adminChecks },
  {
    name: 'harvests-custom',
    scenario: 'trial',
    hash: '#/harvests',
    act: customRange,
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'map-packs', scenario: 'trial', hash: '#/maps', check: adminChecks },
  {
    name: 'map-packs-build',
    scenario: 'trial',
    hash: '#/maps',
    act: openBuild,
    check: adminChecks,
    windowOnly: true,
  },
  {
    name: 'map-packs-building',
    scenario: 'trial',
    hash: '#/maps',
    act: buildPack,
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing', scenario: 'trial', hash: '#/billing', check: adminChecks },
  { name: 'not-found', scenario: 'trial', hash: '#/no-such-page' },
  { name: 'account-menu', scenario: 'active', hash: '#/roster', act: openAccount },
  {
    name: 'club-switcher',
    scenario: 'active',
    hash: '#/roster',
    act: openClubSwitcher,
    only: ONCE,
  },
  { name: 'billing-active', scenario: 'active', hash: '#/billing', only: ONCE },
  { name: 'billing-ending', scenario: 'ending', hash: '#/billing', only: ONCE },
  {
    name: 'billing-past-due',
    scenario: 'pastDue',
    hash: '#/billing',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing-canceled', scenario: 'canceled', hash: '#/billing', only: ONCE },
  {
    name: 'billing-none',
    scenario: 'none',
    hash: '#/billing',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing-no-plans', scenario: 'noPlans', hash: '#/billing', only: ONCE },
  { name: 'billing-no-club', scenario: 'noClub', hash: '#/billing', only: ONCE },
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
  // 3D: Cheaha flat and tilted, and the demo club's own property tilted (MapLibre draws it); and
  // Cheaha flat in Topo and Night Scout. Public land at Cheaha: Talladega National Forest
  // (federal) round Cheaha State Park (state), from our PAD-US archive on the tile host.
  ...(
    [
      ['3d-cheaha-flat', atCheaha, AT_CHEAHA],
      [
        'public-land-cheaha',
        async (page: Page) => {
          await atCheaha(page);
          await drawnAfter(page, () => publicLandOn(page));
          await settle(page);
        },
        AT_CHEAHA,
      ],
      ['3d-cheaha-tilted', async (page: Page) => (await atCheaha(page), tilt3d(page)), AT_CHEAHA],
      ['3d-club-tilted', tilt3d, undefined],
      // The paper styles at Cheaha, picked by name in Layers (Topo follows the page's theme).
      ...(['Topo', 'Night Scout'] as const).map(
        (label) =>
          [
            `style-cheaha-${label.toLowerCase().replace(' ', '-')}`,
            async (page: Page) => {
              await atCheaha(page);
              await drawnAfter(page, () => chooseStyle(label)(page));
              await settle(page);
            },
            AT_CHEAHA,
          ] as const,
      ),
      // Every style in the picker over the sample club (flat farmland: Night Scout's ground and
      // the club's marks in the style's own theme, UI Director's re-review 2026-12-06).
      ...MAP_STYLES.map(
        (style) =>
          [
            `style-club-${style.id}`,
            async (page: Page) => {
              // The club map opens on its default style: nothing to pick (nor to redraw).
              if (!isMapStyleChosen(CLUB_MAP_LAYER_CHOICES, style))
                await drawnAfter(page, () => chooseStyle(style.label)(page));
              await settle(page);
            },
            undefined,
          ] as const,
      ),
    ] as const
  ).map(([name, act, geolocation]): Shot => ({
    name,
    scenario: 'trial',
    hash: '#/club',
    act,
    viewports: TILT_VIEWPORTS,
    only: TILT_ONLY,
    ...(geolocation ? { geolocation } : {}),
  })),
];
/** Every My club state at CLUB_VIEWPORTS (the shell's own My club shot keeps its own). */
const SHOTS: readonly Shot[] = ALL_SHOTS.map((shot) =>
  shot.hash === '#/club' && !shot.viewports ? { ...shot, viewports: CLUB_VIEWPORTS } : shot,
);

/** A page the phone checks open (closing it closes its context). */
type PhonePage = Page;
/** Loads the demo on a phone with touch, in the dark theme. */
type OpenPhone = (scenario: string, hash: string, phone: PhoneViewport) => Promise<PhonePage>;

/** A box in the window, from the page. */
interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}
const boxOf = (page: Page, selector: string) =>
  page.evaluate<Box | null>(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; })()`,
  );

/**
 * The iPhone audit's checks (docs/STATUS.md, 2026-11-28), on the phones in PHONE_VIEWPORTS.
 * `open(scenario, hash, phone)` loads the demo on that phone with touch, in the dark theme.
 */
async function phoneChecks(
  open: OpenPhone,
  problems: string[],
  /** The same in WebKit (Safari's engine), where Playwright's WebKit is installed. */
  openWebKit?: OpenPhone,
) {
  const { sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape } = PHONE_VIEWPORTS;
  /** A screenshot of the window as checked: `phone-<what>-<phone>.png`. */
  const shoot = (page: Page, what: string, phone: PhoneViewport) =>
    page.screenshot({
      path: join(OUT, `phone-${what}-${phone.name.toLowerCase().replaceAll(' ', '-')}.png`),
      fullPage: false,
    });
  const sheetMax = (phone: PhoneViewport) => phone.height * mapChrome.sheet.detents.full + 1;

  // Sign-in: the email field in the first screen on an SE; no map band on a phone either way up.
  for (const phone of [sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape]) {
    const page = await open('signedOut', '', phone);
    const field = await boxOf(page, 'input[type="email"]');
    console.log(
      `${phone.name}: sign-in email field ends at ${field?.bottom}px (first screen ${phone.fold ?? phone.height}px)`,
    );
    if (phone === sePortrait && (!field || field.bottom > (phone.fold ?? phone.height)))
      problems.push(
        `${phone.name}: the sign-in email field ends at ${field?.bottom}px, below the fold`,
      );
    if (
      await page.evaluate<boolean>(
        `!!document.querySelector('${slot('map')}')?.getClientRects().length`,
      )
    )
      problems.push(
        `${phone.name}: the sign-in page shows the sample map (the Card alone, spec 6.3)`,
      );
    await shoot(page, 'signin', phone);
    await page.close();
  }

  // Every tab and More (which holds the club and the account) are on screen and on top, both ways up.
  const navTargets = [
    ...PAGES.filter((p) => !('inMore' in p)).map(
      (p) => `[data-slot="shell-tab-bar"] a[href="#/${p.path}"]`,
    ),
    '[data-slot="shell-tab-bar"] button',
  ];
  for (const phone of [sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape]) {
    const page = await open('active', '#/roster', phone);
    const hidden = await page.evaluate<string[]>(
      `${JSON.stringify(navTargets)}.filter((sel) => {
        const el = document.querySelector(sel); if (!el) return true;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return true;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !hit || !el.contains(hit);
      })`,
    );
    for (const sel of hidden)
      problems.push(
        `${phone.name}: ${sel} is not on screen ` +
          (await page.evaluate<string>(
            `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return JSON.stringify([r.left, r.top, r.right, r.bottom, innerWidth, innerHeight, h && h.className]); })()`,
          )),
      );
    // The roster filter: each tab's words on one line (a tab is one row, under 48 px).
    const wrapped = await page.evaluate<string[]>(
      `[...document.querySelectorAll('[data-slot="tabs-trigger"]')].filter((el) => el.getBoundingClientRect().height > ${mapChrome.stack.button} + 1).map((el) => el.textContent)`,
    );
    for (const w of wrapped) problems.push(`${phone.name}: the roster filter "${w}" wraps`);
    await shoot(page, 'roster', phone);
    await page.close();
  }

  // The full-screen Club QR code: at its top, the whole code in the window, either way up.
  for (const phone of [sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape]) {
    const page = await open('active', '#/roster', phone);
    await clubQrInView(page, phone.name, problems);
    await shoot(page, 'club-qr', phone);
    await page.close();
  }
  // Layers closed by a tap: no ring, no tooltip left on its button; in WebKit too where it is
  // installed (`openWebKit`).
  for (const phone of [sePortrait, iphone15Portrait]) {
    const page = await open('trial', '#/club', phone);
    await page.waitForSelector(GROUND_DRAWN);
    await layersQuietAfterTap(page, phone.name, problems);
    await page.close();
    const webkit = await openWebKit?.('trial', '#/club', phone);
    if (webkit) {
      await webkit.waitForSelector(GROUND_DRAWN);
      await layersQuietAfterTap(webkit, `${phone.name} WebKit`, problems, 'webkit');
      await webkit.close();
    }
  }

  // Phone sheets: as tall as their contents, never over the full detent, Sign out reachable.
  for (const phone of [sePortrait, iphone15Portrait]) {
    const sheets: [string, string, (page: PhonePage) => Promise<void>][] = [
      // The More sheet holds the club and the account (Theme, Privacy, Terms, Sign out).
      ['More sheet', 'dialog[open]', openMore],
    ];
    for (const [name, selector, act] of sheets) {
      const page = await open('active', '#/roster', phone);
      await act(page);
      await page.waitForSelector(selector);
      await page.waitForTimeout(250);
      const sheet = await boxOf(page, selector);
      console.log(`${phone.name}: ${name} ${sheet?.height}px of ${phone.height}px`);
      if (!sheet || sheet.height > sheetMax(phone))
        problems.push(
          `${phone.name}: the ${name} is ${sheet?.height}px tall, over ${sheetMax(phone)}px`,
        );
      // Scrolled to inside the sheet, as a thumb would: it must then be in the window.
      const button = await page.evaluate<Box | null>(
        `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${selector} button`)})]
          .find((el) => el.textContent.trim() === 'Sign out'); if (!b) return null;
          b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; })()`,
      );
      // 1 px of slack for the sheet's subpixel top (scrolled to, it ends on the window's edge).
      if (!button || button.top < 0 || button.bottom > phone.height + 1)
        problems.push(`${phone.name}: Sign out in the ${name} cannot be reached`);
      await shoot(page, name.toLowerCase().replaceAll(' ', '-'), phone);
      await page.close();
    }
    const page = await open('trial', '#/club', phone);
    await page.waitForSelector(GROUND_DRAWN);
    await openStand(page);
    const drawer = await boxOf(page, OPEN_SHEET);
    console.log(`${phone.name}: stand drawer ${drawer?.height}px of ${phone.height}px`);
    if (!drawer || drawer.height > sheetMax(phone))
      problems.push(
        `${phone.name}: the stand drawer is ${drawer?.height}px tall, over ${sheetMax(phone)}px`,
      );
    await shoot(page, 'stand-drawer', phone);
    await page.close();
  }
}

/**
 * The full-screen Club QR code on a phone (UAT 2026-12-05): it opens at its top, focus on the
 * club's name (not Print, near its foot), and the whole code is in the window without scrolling,
 * upright on an SE and on a phone on its side.
 */
async function clubQrInView(page: Page, label: string, problems: string[]) {
  await openInvite(page);
  await page.getByRole('button', { name: SHOW_FULL_SCREEN }).click();
  await page.waitForSelector('dialog[data-print-sheet][open] [data-testid="club-qr-full"] svg');
  await page.waitForTimeout(250);
  const { found, size } = await page.evaluate<{ found: string[]; size: string }>(
    `(() => { ${BOX_JS}
      const out = [];
      const sheet = document.querySelector('dialog[data-print-sheet][open]');
      const title = sheet.querySelector('h2');
      if (document.activeElement !== title)
        out.push('focus opened on ' + (document.activeElement?.textContent?.trim() || document.activeElement?.tagName) + ', not the club name');
      if (sheet.scrollTop > 0) out.push('the sheet opened scrolled down by ' + sheet.scrollTop + 'px');
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      if (!inside(box(title), view)) out.push('the club name is out of sight');
      const code = box(sheet.querySelector('[data-testid="club-qr-full"]'));
      if (!inside(code, view)) out.push('the code is cut off: ' + JSON.stringify(code));
      const size = Math.round(code.right - code.left) + ' px, ' + Math.round(code.top) + ' to ' + Math.round(code.bottom) + ' of ' + innerHeight;
      return { found: out, size };
    })()`,
  );
  console.log(`${label}: Club QR code ${size}`);
  for (const f of found) problems.push(`${label}: ${f}`);
}

/**
 * Layers closed by a tap gives focus back to its button quietly (UAT 2026-12-05, iPhone 15): no
 * ring and no "Layers" tooltip, 3 s on, after WebKit's hover too (UAT 2026-12-06); reached from
 * the keyboard, both show.
 */
async function layersQuietAfterTap(
  page: Page,
  label: string,
  problems: string[],
  engine: 'chromium' | 'webkit' = 'chromium',
) {
  const LAYERS = 'button[aria-label="Layers"]';
  // WebKit's <dialog> gives focus back to the element focused before showModal() itself as it
  // closes, and shows it (:focus-visible) after a tap too (UAT 2026-12-06: the "Layers" tooltip
  // opened on Close and stayed). Chromium shows no focus there, so in Chromium it is done here
  // as WebKit does; in WebKit itself, it is WebKit's own.
  if (engine === 'chromium')
    await page.evaluate(
      `(() => {
        const show = HTMLDialogElement.prototype.showModal, close = HTMLDialogElement.prototype.close;
        HTMLDialogElement.prototype.showModal = function () { this.__opener = document.activeElement; show.call(this); };
        HTMLDialogElement.prototype.close = function () { close.call(this); this.__opener?.focus({ focusVisible: true }); };
      })()`,
    );
  const tap = async (selector: string) => {
    const b = await boxOf(page, selector);
    if (b) await page.touchscreen.tap((b.left + b.right) / 2, (b.top + b.bottom) / 2);
  };
  /** Whether the button draws its focus ring (a box-shadow), and a tooltip shows. */
  const shows = () =>
    page.evaluate<[boolean, boolean]>(
      `[getComputedStyle(document.querySelector('${LAYERS}')).boxShadow !== 'none',
        !!document.querySelector('[data-slot="tooltip-content"]')]`,
    );
  await tap(LAYERS);
  await page.waitForSelector('dialog[open] button[aria-label="Close"]');
  await tap('dialog[open] button[aria-label="Close"]');
  // UAT 2026-12-06 (WebKit) still saw the tooltip 3 s after the tap: WebKit keeps a hover where
  // the finger lifted and, as the sheet goes, sends the button under it a still mouse move.
  // Chromium sends none, so it is sent here as WebKit does.
  await page.evaluate(
    `document.querySelector('${LAYERS}').dispatchEvent(new PointerEvent('pointermove',
      { pointerType: 'mouse', bubbles: true, movementX: 0, movementY: 0 }))`,
  );
  await page.waitForTimeout(3000);
  const [ring, tooltip] = await shows();
  if (ring) problems.push(`${label}: Layers keeps a focus ring after a tap closes it`);
  if (tooltip) problems.push(`${label}: the "Layers" tooltip shows after a tap closes Layers`);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  const [keyRing, keyTooltip] = await shows();
  if (!keyRing || !keyTooltip)
    problems.push(`${label}: Layers reached by Tab shows no ${keyRing ? 'tooltip' : 'focus ring'}`);
}

/**
 * The first paint on slow 3G (UI review 2026-12-09, second pass: My club and Billing were blank
 * for 1-2 s until the app's code ran). A kept session's cold load under Chrome's throttling (400
 * ms and 500 Kbps), frames sampled every FRAME_MS from the response: from the first paint until
 * React draws, every frame shows index.html's placeholder (first-paint.ts), never a blank page;
 * the frame about FIRST_PAINT_SAMPLE_MS after the first paint is checked and kept: the shell's
 * tab bar with its real words on a phone, My club's map in its stored style's own ground (Hybrid
 * by default, Topo when stored) under the sheet's header or beside the panel's rows, Billing's
 * cards, and the page in its theme's canvas. React never draws before the app's stylesheets are on
 * (they load without blocking the first paint, which has its own), and Billing's and Stands and
 * zones' cards stand where they land from the first paint on (steadyChecks).
 */
const SLOW_3G = { latency: 400, kbps: 500 };
const FRAME_MS = 100;
const FIRST_PAINT_SAMPLE_MS = 300;
const FIRST_PAINT_VIEWPORTS: readonly Viewport[] = [
  { name: '375', width: 375, height: 667, touch: true },
  { name: '390', width: 390, height: 844, touch: true },
  { name: '1280', width: 1280, height: 860 },
];
/**
 * The pages whose boxes (STEADY_ATTRIBUTE) stand where they land from the first paint: their
 * names, those whose height is held too, and the demo clubs each is loaded as. Billing (UI review
 * 2026-12-09, round 4): a paid club, one on its free trial (the trial's line), one ending its
 * trial (the line and a notice above the cards), one set not to renew and one past due (notices),
 * and one with no subscription (the offer to subscribe in place of the plan card). Stands and
 * zones: an admin's and a member's page of one, three and five stands (the Zones card under
 * them). Each with its shape kept from its last load (clubShape.ts), where nothing may move, and
 * on a first visit with nothing kept (`firstVisit`): Billing then draws a paid club's shape
 * (BILLING_FIRST_VISIT, UI Director's #346 review, #349: never a blank content area), so its
 * cards must stand where the paid demo club's land (`{ drawsAs: 'active' }`) until the data comes,
 * and may move once then (a club of another shape: reported, accepted in the 2026-12-10 UAT);
 * Stands and zones draws the first visit's shape, which may move once (`mayMove`: measured and
 * reported, not held).
 */
const STEADY_PAGES = {
  billing: {
    boxes: ['plan', 'invoices'],
    heights: ['plan'],
    loaded: ['active', 'freeTrial', 'trial', 'ending', 'pastDue', 'none'],
    firstVisit: { drawsAs: 'active' },
  },
  stands: {
    boxes: ['stands', 'zones'],
    heights: [],
    loaded: ['oneStand', 'active', 'fiveStands', 'memberOneStand', 'member', 'memberFiveStands'],
    firstVisit: 'mayMove',
  },
} as const satisfies Record<
  string,
  {
    boxes: readonly string[];
    heights: readonly string[];
    loaded: readonly DemoScenario[];
    firstVisit: 'mayMove' | { drawsAs: DemoScenario };
  }
>;
/** Browser storage a page keeps for its placeholder (Billing's shape), read after it loads. */
const KEPT_FOR_PLACEHOLDER = [CLUB_SHAPE_PREFIX, CLUB_SHAPE_CLUB];
/**
 * The first paint's cases: My club in each theme (and a stored Topo in daylight: the map's place
 * is Topo's paper, not Hybrid's olive), and each STEADY_PAGES page in each theme as each of its
 * demo clubs, whose shape this device remembers from loading it, and on a first visit where the
 * page has one (steadyChecks).
 */
const FIRST_PAINT_CASES = [
  ...(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((theme) => ({
    path: 'club',
    theme,
    basemap: null as string | null,
    club: null as DemoScenario | null,
    firstVisit: false,
  })),
  { path: 'club', theme: 'light' as const, basemap: 'topo', club: null, firstVisit: false },
  ...(Object.keys(STEADY_PAGES) as SteadyPath[]).flatMap((path) =>
    (Object.keys(THEMES) as (keyof typeof THEMES)[]).flatMap((theme) =>
      STEADY_PAGES[path].loaded.flatMap((club: DemoScenario) =>
        [false, true].map((firstVisit) => ({
          path,
          theme,
          basemap: null,
          club,
          firstVisit,
        })),
      ),
    ),
  ),
];
interface FirstPaintFrame {
  paintedAt: number | null;
  at: number;
  page: string | null;
  shown: boolean;
  canvas: string;
  map: string | null;
  tabs: string | null;
  rows: number;
  /** The placeholder's steady boxes (STEADY_ATTRIBUTE): each one's top and height. */
  steady: SteadyBoxes;
  react: boolean;
  /** The app's stylesheets are on (APP_STYLE_ATTRIBUTE: media="all"), as React draws. */
  appStyles: boolean;
}
type SteadyPath = keyof typeof STEADY_PAGES;
type SteadyFirstVisit = (typeof STEADY_PAGES)[SteadyPath]['firstVisit'];
const isSteady = (path: string): path is SteadyPath => path in STEADY_PAGES;
/** A page's steady boxes by name, where they stand (null: not drawn). */
type SteadyBoxes = Record<string, { top: number; height: number } | null>;
/** The visible steady boxes in `root` (the page, or the first paint's placeholder). */
const STEADY_BOXES = (root: string) => `(() => {
  const boxes = {};
  for (const box of (${root}).querySelectorAll('[${STEADY_ATTRIBUTE}]')) {
    const r = box.getBoundingClientRect();
    if (r.height > 0) boxes[box.getAttribute('${STEADY_ATTRIBUTE}')] = { top: Math.round(r.top), height: Math.round(r.height) };
  }
  return boxes;
})()`;
const FIRST_PAINT_FRAME = `(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const html = document.documentElement;
  const fp = performance.getEntriesByName('first-paint')[0];
  const appStyles = [...document.querySelectorAll('link[${APP_STYLE_ATTRIBUTE}]')].every((l) => l.media === 'all');
  if (!html) return { paintedAt: fp ? Math.round(fp.startTime) : null, at: Math.round(performance.now()), page: null, shown: false, canvas: '', map: null, tabs: null, rows: 0, steady: {}, react: false, appStyles };
  const page = html.getAttribute(${JSON.stringify(FIRST_PAINT_ATTRIBUTE)});
  const el = page && document.querySelector('[${FIRST_PAINT_PAGE_ATTRIBUTE}="' + page + '"]');
  const map = el && el.querySelector('[data-shape="map"]');
  const tabs = el && el.querySelector('[data-slot="shell-skeleton-tabs"]');
  return {
    paintedAt: fp ? Math.round(fp.startTime) : null,
    at: Math.round(performance.now()),
    page,
    shown: !!el && vis(el.firstElementChild),
    canvas: document.body ? getComputedStyle(document.body).backgroundColor : '',
    map: vis(map) ? getComputedStyle(map).backgroundColor : null,
    tabs: vis(tabs) ? tabs.innerText.replace(/\\s+/g, ' ').trim() : null,
    rows: el ? [...el.querySelectorAll('[data-shape="panel"] [data-shape="row"]')].filter(vis).length : 0,
    steady: el ? ${STEADY_BOXES('el')} : {},
    react: !page && !!document.querySelector('[data-slot="shell-skeleton"], [data-slot="loading"], h1'),
    appStyles,
  };
})()`;
/** `#rrggbb` as the rgb() getComputedStyle reads. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

async function firstPaintChecks(
  open: (viewport: Viewport) => Promise<{
    context: {
      addInitScript(script: string): Promise<void>;
      newCDPSession(page: never): Promise<Cdp>;
      close(): Promise<void>;
    };
    page: Page;
  }>,
  origin: string,
  problems: string[],
) {
  for (const viewport of FIRST_PAINT_VIEWPORTS)
    for (const { path, theme, basemap, club, firstVisit } of FIRST_PAINT_CASES) {
      const label = `first-paint ${path}${basemap ? ` ${basemap}` : ''}${club ? ` ${club}` : ''}${firstVisit ? ' first-visit' : ''} ${viewport.name} ${THEMES[theme]}`;
      // A steady page's club loaded first: where its boxes land, and what it keeps for its
      // placeholder on this device (Billing's shape), as a cold load after a visit has it (on a
      // first visit, nothing).
      const loaded =
        club && isSteady(path)
          ? await loadedStage(open, origin, viewport, theme, path, club)
          : null;
      const kept = firstVisit ? {} : loaded?.kept;
      const { context, page } = await open(viewport);
      const stored: Record<string, string> = {
        [THEME_STORAGE_KEY]: theme,
        [SECURE_KEYS.webClubRefreshToken]: 'kept',
        ...(basemap ? { [LAYERS_STORAGE_KEY]: JSON.stringify({ basemap }) } : {}),
        ...kept,
      };
      await context.addInitScript(
        `try { for (const [k, v] of Object.entries(${JSON.stringify(stored)})) localStorage.setItem(k, v); } catch {}
         window.__csp = [];
         document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
      );
      const cdp = await context.newCDPSession(page as never);
      await cdp.send('Network.enable', {});
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: SLOW_3G.latency,
        downloadThroughput: (SLOW_3G.kbps * 1000) / 8,
        uploadThroughput: (SLOW_3G.kbps * 1000) / 8,
      });
      const goto = page.goto.bind(page) as (u: string, o: object) => Promise<unknown>;
      await goto(`${origin}${ADMIN_PATH}#/${path}`, { waitUntil: 'commit' });
      const frames: FirstPaintFrame[] = [];
      let sample: FirstPaintFrame | undefined;
      // Until React draws (the hand-over is checked too), or about 15 s.
      for (let i = 0; i < 150; i++) {
        const frame = await page.evaluate<FirstPaintFrame>(FIRST_PAINT_FRAME);
        frames.push(frame);
        if (frame.react) break;
        if (
          !sample &&
          frame.paintedAt !== null &&
          frame.at >= frame.paintedAt + FIRST_PAINT_SAMPLE_MS
        ) {
          sample = frame;
          const shoot = page.screenshot.bind(page) as (o: object) => Promise<unknown>;
          await shoot({
            path: join(OUT, `${label.replace(/ /g, '-')}.jpg`),
            type: 'jpeg',
            quality: 55,
          });
        } else await page.waitForTimeout(FRAME_MS);
      }
      if (!frames.at(-1)?.react)
        problems.push(`${label}: React had not drawn after ${frames.length} frames`);
      const blank = frames.filter((f) => f.paintedAt !== null && !f.react && !f.shown);
      if (blank.length)
        problems.push(`${label}: ${blank.length} frames after the first paint show no placeholder`);
      // The app's stylesheets load without blocking the first paint; React never draws unstyled.
      const unstyled = frames.find((f) => f.react && !f.appStyles);
      if (unstyled)
        problems.push(
          `${label}: React drew at ${unstyled.at} ms before the app's stylesheets were on`,
        );
      if (!sample) {
        problems.push(
          `${label}: no frame ${FIRST_PAINT_SAMPLE_MS} ms after the first paint before React drew (${frames.length} frames)`,
        );
      } else {
        const want = (hex: string) => rgb(hex);
        const desktop = viewport.width >= breakpoints.desktop;
        if (sample.page !== path || !sample.shown)
          problems.push(`${label}: the first paint is blank (page ${sample.page})`);
        if (sample.canvas !== want(themes[theme].colors.canvas))
          problems.push(`${label}: the page is ${sample.canvas}, not the theme's canvas`);
        if (!desktop) {
          const words = [...TABS.map((t) => t.label), MORE_LABEL];
          if (!sample.tabs || words.some((w) => !sample.tabs!.includes(w)))
            problems.push(`${label}: the tab bar reads "${sample.tabs}", not ${words.join(', ')}`);
        }
        if (path === 'club') {
          const style = mapStyleIdOf(
            parseLayerChoices(basemap ? { basemap } : {}, CLUB_MAP_LAYER_CHOICES),
            theme,
          );
          const ground = want(basemapPalettes[style].ground);
          if (sample.map !== ground)
            problems.push(
              `${label}: the map's place is ${sample.map}, not ${style}'s ground ${ground}`,
            );
          if (desktop && sample.rows === 0)
            problems.push(`${label}: no Needs you rows beside the map`);
        }
        if (loaded && isSteady(path))
          await steadyChecks(
            open,
            origin,
            viewport,
            theme,
            label,
            path,
            loaded,
            firstVisit,
            sample.steady,
            problems,
          );
        firstPaintReport.push(
          `${label}: first paint at ${sample.paintedAt} ms, sampled at ${sample.at} ms, React drew at ${frames.at(-1)?.at} ms (app styles on: ${frames.at(-1)?.appStyles})`,
        );
      }
      for (const v of await page.evaluate<string[]>('window.__csp'))
        problems.push(`${label}: CSP violation ${v}`);
      await context.close();
    }
}
const firstPaintReport: string[] = [];

/**
 * A steady page loaded as demo club `club`: its boxes where they land, and the browser storage it
 * keeps for its placeholder (KEPT_FOR_PLACEHOLDER), which a cold load then reads.
 */
async function loadedStage(
  open: Parameters<typeof firstPaintChecks>[0],
  origin: string,
  viewport: Viewport,
  theme: keyof typeof THEMES,
  path: SteadyPath,
  club: DemoScenario,
): Promise<{ club: DemoScenario; boxes: SteadyBoxes; kept: Record<string, string> }> {
  const { context, page } = await open(viewport);
  await context.addInitScript(
    `try { localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)}, ${JSON.stringify(theme)}); } catch {}`,
  );
  await page.goto(`${origin}${ADMIN_PATH}?demo=${club}#/${path}`);
  await page.waitForSelector('h1');
  // Loaded: the page's own boxes, not its placeholder's.
  await page.waitForSelector(`[${STEADY_ATTRIBUTE}]:not([data-shape])`);
  await page.waitForTimeout(300);
  const boxes = await page.evaluate<SteadyBoxes>(STEADY_BOXES('document'));
  const kept = await page.evaluate<Record<string, string>>(
    `Object.fromEntries(Object.keys(localStorage).filter((k) => ${JSON.stringify(KEPT_FOR_PLACEHOLDER)}.some((p) => k.startsWith(p))).map((k) => [k, localStorage.getItem(k)]))`,
  );
  await context.close();
  return { club, boxes, kept };
}

/**
 * A page's cards stand still from the first paint to its data (UI review 2026-12-09, round 3:
 * Billing's Invoices card moved 37 px when the title drew and 103 px when the data came; round
 * 4: a trial or a notice moved Billing's, and Stands and zones' moved 24 px beside the sidebar
 * and 88 px on a phone): with what the page kept on this device from its last load (`loaded`),
 * the first paint's boxes (`first`, sampled above) and those with the page's title drawn over its
 * placeholder (the `loading` demo) must stand where the club's land, the heights it holds too.
 * On a first visit (`firstVisit`: nothing kept) the page does not know the club's shape: Billing
 * draws its first-visit shape (a paid club's) at the first two stages, held where the paid demo
 * club (`drawsAs`) lands, and Stands and zones' first visit shape is reported, not held.
 */
async function steadyChecks(
  open: Parameters<typeof firstPaintChecks>[0],
  origin: string,
  viewport: Viewport,
  theme: keyof typeof THEMES,
  label: string,
  path: SteadyPath,
  loaded: Awaited<ReturnType<typeof loadedStage>>,
  firstVisit: boolean,
  first: SteadyBoxes,
  problems: string[],
) {
  const { boxes, heights } = STEADY_PAGES[path];
  const { context, page } = await open(viewport);
  const kept = firstVisit ? {} : loaded.kept;
  await context.addInitScript(
    `try { for (const [k, v] of Object.entries(${JSON.stringify({ [THEME_STORAGE_KEY]: theme, ...kept })})) localStorage.setItem(k, v); } catch {}`,
  );
  // The page's own title over its placeholder (the shell's has none).
  await page.goto(`${origin}${ADMIN_PATH}?demo=loading#/${path}`);
  await page.waitForSelector('h1');
  await page.waitForSelector(`[data-slot="loading"] [${STEADY_ATTRIBUTE}]`);
  await page.waitForTimeout(300);
  const title = await page.evaluate<SteadyBoxes>(STEADY_BOXES('document'));
  await context.close();
  const mode: SteadyFirstVisit = STEADY_PAGES[path].firstVisit;
  const mayMove = firstVisit && mode === 'mayMove';
  // A first visit's placeholder draws the shape of the club it names (Billing: a paid club's).
  const drawsAs = firstVisit && typeof mode === 'object' ? mode.drawsAs : null;
  const placeholder =
    drawsAs === null || drawsAs === loaded.club
      ? loaded
      : await loadedStage(open, origin, viewport, theme, path, drawsAs);
  const stages: [string, SteadyBoxes][] = [
    ['first paint', first],
    ['title drawn', title],
    [`loaded (${loaded.club})`, loaded.boxes],
  ];
  const say = (at: SteadyBoxes) =>
    boxes
      .map(
        (name) =>
          `${name} ${at[name]?.top ?? '-'}${(heights as readonly string[]).includes(name) ? `/${at[name]?.height ?? '-'}` : ''}`,
      )
      .join(', ');
  if (!boxes.some((name) => loaded.boxes[name]))
    problems.push(`${label}: the loaded page draws none of ${boxes.join(', ')}`);
  for (const [stage, at] of stages) {
    if (mayMove) break;
    // Before the data (first paint, title drawn) the placeholder's shape; then the club's own.
    const [where, want] =
      stage === stages.at(-1)![0]
        ? ['where it lands', loaded.boxes]
        : [`where ${placeholder.club}'s land, the first visit's shape`, placeholder.boxes];
    for (const name of boxes)
      if (
        at[name]?.top !== want[name]?.top ||
        ((heights as readonly string[]).includes(name) && at[name]?.height !== want[name]?.height)
      )
        problems.push(
          `${label}: the ${name} card at ${stage} (${say(at)}) is not ${where} (${say(want)})`,
        );
  }
  firstPaintReport.push(
    `${label}: cards ${stages.map(([stage, at]) => `${stage} ${say(at)}`).join('; ')}`,
  );
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const load = createRequire(join(WEB, 'package.json'));
  // Loaded by name at run time, from NODE_PATH (the preinstalled copy), never bundled.
  const playwright = load(['play', 'wright'].join('')) as {
    chromium: Engine;
    webkit: Engine;
  };
  type Browser = { newContext(o: object): Promise<Context>; close(): Promise<void> };
  interface Engine {
    launch(o: object): Promise<Browser>;
  }
  interface Context extends RoutableContext {
    addInitScript(script: string): Promise<void>;
    newCDPSession(page: Page): Promise<Cdp>;
    newPage(): Promise<
      Page & {
        on(event: 'console', fn: (m: { text(): string; type(): string }) => void): void;
        on(
          event: 'requestfailed',
          fn: (r: { url(): string; failure(): { errorText: string } | null }) => void,
        ): void;
        on(event: 'response', fn: (r: { url(): string; status(): number }) => void): void;
      }
    >;
    close(): Promise<void>;
  }
  const axeSource = readFileSync(load.resolve('axe-core/axe.min.js'), 'utf8');
  const { server, origin } = await serveKit(WEB);
  const only = ONLY_SHOTS?.split(',');
  // Live USGS tiles go out through the session's proxy when there is one; the demo stays local.
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const browser = await playwright.chromium.launch(
    proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {},
  );
  const archives = standInArchives(process.env);
  const newContext = async (o: object, engine: Browser = browser) => {
    const context = await engine.newContext(o);
    if (archives.size > 0) await standInTileHost(context, archives);
    return context;
  };
  const problems: string[] = [];
  const coverage: string[] = [];
  let count = 0;
  try {
    if (!only || only.includes('phones')) {
      // WebKit, where Playwright's is installed (it is never installed here, `playwright install`).
      const webkit = await playwright.webkit
        .launch(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {})
        .catch(() => null);
      if (!webkit) console.log('WebKit is not installed here: its phone checks are skipped.');
      const opener =
        (engine: Browser) => async (scenario: string, hash: string, phone: PhoneViewport) => {
          const context = await newContext(
            {
              viewport: { width: phone.width, height: phone.height },
              deviceScaleFactor: 1,
              isMobile: true,
              hasTouch: true,
              reducedMotion: 'reduce',
              timezoneId: 'America/Chicago',
            },
            engine,
          );
          const page = (await context.newPage()) as unknown as PhonePage;
          await page.goto(`${origin}${ADMIN_PATH}?demo=${scenario}${hash}`);
          await page.waitForSelector('h1');
          await page.waitForTimeout(400);
          const close = page.close.bind(page);
          page.close = async () => {
            await close();
            await context.close();
          };
          return page;
        };
      try {
        await phoneChecks(opener(browser), problems, webkit ? opener(webkit) : undefined);
      } finally {
        await webkit?.close();
      }
    }
    if (!only || only.includes('first-paint'))
      await firstPaintChecks(
        async (viewport) => {
          const context = await newContext({
            viewport: { width: viewport.width, height: viewport.height },
            deviceScaleFactor: 1,
            ...(viewport.touch ? { isMobile: true, hasTouch: true } : {}),
            reducedMotion: 'reduce',
          });
          return { context, page: (await context.newPage()) as unknown as Page };
        },
        origin,
        problems,
      );
    for (const shot of SHOTS) {
      if (only && !only.includes(shot.name)) continue;
      for (const viewport of viewportsFor(shot)) {
        const { width } = viewport;
        for (const theme of Object.keys(THEMES) as (keyof typeof THEMES)[]) {
          if (shot.only && !shot.only.some(([w, t]) => w === width && t === theme)) continue;
          if (viewport.touch && !shot.viewports && theme !== 'dark') continue;
          const context = await newContext({
            viewport: { width, height: viewport.height },
            deviceScaleFactor: 1,
            ...(viewport.touch ? { isMobile: true, hasTouch: true } : {}),
            reducedMotion: 'reduce',
            // The sample club is in Illinois: its sunrise and sunset read in its own time.
            timezoneId: 'America/Chicago',
            ...(shot.geolocation
              ? { geolocation: shot.geolocation, permissions: ['geolocation'] }
              : {}),
          });
          await context.addInitScript(
            `try { localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)}, ${JSON.stringify(theme)}); } catch {}
             window.__csp = [];
             document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
          );
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('console', (m) => {
            if (m.type() === 'error') errors.push(m.text());
          });
          // Every tile request that fails (CORS, network) or is refused: none may (UAT
          // 2026-12-06: every public land tile failed CORS in Chromium).
          const failedTiles: string[] = [];
          const isTile = (url: string) => MAP_TILE_ORIGINS.some((o) => url.startsWith(o));
          const short = (url: string) => url.slice(0, 120);
          page.on('requestfailed', (r) => {
            const why = r.failure()?.errorText ?? '';
            // A tile MapLibre no longer wants (the view moved on) is cancelled, not failed.
            if (isTile(r.url()) && !/ERR_ABORTED/.test(why))
              failedTiles.push(`${why} ${short(r.url())}`);
          });
          page.on('response', (r) => {
            if (isTile(r.url()) && r.status() >= 400)
              failedTiles.push(`${r.status()} ${short(r.url())}`);
          });
          const label = `${shot.name} ${viewport.name} ${THEMES[theme]}`;
          await page.goto(
            `${origin}${ADMIN_PATH}${shot.path ?? `?demo=${shot.scenario}${shot.hash}`}`,
          );
          await page.waitForSelector(shot.ready ?? 'h1');
          await page.waitForTimeout(400);
          // My club and sign-in draw the sample pack once the archive is read.
          if (
            (shot.hash === '#/club' && !['noClub', 'loading', 'noLine'].includes(shot.scenario)) ||
            // Sign-in draws the sample's map beside the form on a desktop only.
            (shot.scenario === 'signedOut' && width >= breakpoints.desktop)
          )
            await page.waitForSelector(GROUND_DRAWN);
          if (shot.act) await shot.act(page);
          await page.waitForLoadState('networkidle');
          if (shot.coverage) {
            const { map, overlays } = await chromeRects(page);
            const report = measureCoverage(map, overlays, width);
            coverage.push(
              `${label}: ${formatCoverage(report.fraction)} of the map (budget ${formatCoverage(report.budget)})`,
            );
            if (shot.coverage === 'budget' && !report.withinBudget)
              problems.push(
                `${label}: map chrome covers ${formatCoverage(report.fraction)}, over the ${formatCoverage(report.budget)} budget`,
              );
          }
          if (shot.hash === '#/club') await labelChecks(page, label, problems);
          if (shot.check) await shot.check(page, label, problems);
          const csp = await page.evaluate<string[]>('window.__csp');
          for (const v of csp) problems.push(`${label}: CSP violation ${v}`);
          for (const e of errors) problems.push(`${label}: console error ${e}`);
          if (failedTiles.length)
            problems.push(
              `${label}: ${failedTiles.length} tile requests failed, first ${failedTiles[0]}`,
            );
          const overflow = await page.evaluate<number>(
            'document.documentElement.scrollWidth - document.documentElement.clientWidth',
          );
          if (overflow > 0) problems.push(`${label}: scrolls sideways by ${overflow}px`);
          await page.evaluate(`${axeSource};0`);
          const axe = await page.evaluate<string[]>(
            `axe.run(document).then((r) => r.violations
               .filter((v) => v.impact === 'serious' || v.impact === 'critical')
               .map((v) => v.id + ' (' + v.impact + '): ' + v.nodes.map((n) => n.target.join(' ')).join(', ')))`,
          );
          for (const a of axe) problems.push(`${label}: axe ${a}`);
          if (shot.name === 'roster' && width === 390) {
            // The More tab: expanded and its sheet holding focus while open, focus back on close.
            await page.getByRole('button', { name: /^More/ }).click();
            await page.waitForSelector('dialog[open]');
            for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
            const inside = await page.evaluate<boolean>(
              "!!document.activeElement && !!document.activeElement.closest('dialog[open]')",
            );
            if (!inside) problems.push(`${label}: focus left the More sheet`);
            await page.keyboard.press('Escape');
            const back = await page.evaluate<string>(
              "document.querySelector('dialog[open]') ? 'open' : (document.activeElement && document.activeElement.getAttribute('aria-expanded')) || ''",
            );
            if (back !== 'false') problems.push(`${label}: Esc did not return focus to More`);
          }
          await page.screenshot({
            path: join(OUT, `${shot.name}-${viewport.name}-${THEMES[theme]}.png`),
            fullPage: !shot.windowOnly,
          });
          if (viewport.touch && shot.name === 'my-club')
            await touchChecks(page, await context.newCDPSession(page), label, problems);
          count += 1;
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`${count} screenshots in ${OUT}`);
  if (coverage.length) console.log(['Map chrome coverage:', ...coverage].join('\n'));
  if (touchReport.length) console.log(['Touch (map zoom):', ...touchReport].join('\n'));
  if (fillReport.length)
    console.log(['Editors (the property in the open map):', ...fillReport].join('\n'));
  if (standsReport.length) console.log(['Stands and zones:', ...standsReport].join('\n'));
  if (controlReport.length) console.log(['Control sizes:', ...controlReport].join('\n'));
  if (adminReport.length) console.log(['Admin pages (rows, text):', ...adminReport].join('\n'));
  if (paneReport.length) console.log(['Sign-in map pane:', ...paneReport].join('\n'));
  if (firstPaintReport.length)
    console.log(['First paint (slow 3G):', ...firstPaintReport].join('\n'));
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('No CSP violations, no sideways scroll, no serious or critical axe issues.');
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
