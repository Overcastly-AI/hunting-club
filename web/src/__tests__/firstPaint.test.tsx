// The first paint's script (UI review 2026-12-09, second pass): it names the page, the map style
// and the kept shapes on <html> before the app runs, and comes off once React draws.
// The markup: firstPaintMarkup.test.tsx; the hand-over to React: firstPaintHandover.test.tsx.
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE } from '@huntclub/design';
import { CLUB_MAP_LAYER_CHOICES, mapStyleIdOf, SECURE_KEYS } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import {
  endFirstPaint,
  FIRST_PAINT_ATTRIBUTE,
  firstPaintShown,
  SHAPE_ROOT_ATTRIBUTES,
  BILLING_SHAPE_ATTRIBUTES,
  PLACES_ROWS_ATTRIBUTES,
  PLACES_SHAPE_ATTRIBUTES,
} from '../components/firstPaint';
import { PLACES_FIRST_VISIT, rememberPlacesShape } from '../placesShape';
import { BILLING_FIRST_VISIT } from '../billingShape';
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import { storedLayerChoices } from '../map/basemap';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { firstPaintJs } from '../shell/firstPaintBuild';
import { HOME_PATH } from '../shell/routes';

const html = document.documentElement;
const SESSION = SECURE_KEYS.webClubRefreshToken;

/** Runs the first-paint script at `url`, as the browser does in <head>. */
function boot(url: string) {
  history.replaceState(null, '', url);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline script, as the browser does
  new Function(firstPaintJs())();
}

afterEach(() => {
  endFirstPaint();
  html.removeAttribute(THEME_ATTRIBUTE);
  localStorage.clear();
  history.replaceState(null, '', '/');
});

const root = ADMIN_PATH;

describe('first paint script: the page and the map style', () => {
  it('names the page and the default map style for a kept session', () => {
    localStorage.setItem(SESSION, 'r');
    boot(root);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe(HOME_PATH);
    expect(firstPaintShown()).toBe(true);
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(
      mapStyleIdOf(CLUB_MAP_LAYER_CHOICES, 'dark'),
    );
  });

  it.each([
    ['topo', 'light'],
    ['topo', 'dark'],
    ['aerial', 'light'],
    ['hybrid', 'light'],
  ] as const)('reads a stored %s in the %s theme as the app will', (basemap, theme) => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify({ basemap }));
    html.setAttribute(THEME_ATTRIBUTE, theme);
    boot(`${root}#/billing`);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe('billing');
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(mapStyleIdOf(storedLayerChoices(), theme));
  });

  it('takes the defaults for unreadable choices', () => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(LAYERS_STORAGE_KEY, '{not json');
    boot(root);
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(
      mapStyleIdOf(CLUB_MAP_LAYER_CHOICES, 'dark'),
    );
  });
});

describe('first paint script: leaving the page to React', () => {
  it.each([
    ['no kept session', null, root],
    ['an unknown page', 'r', `${root}#/nowhere`],
    ['a path off the admin', 'r', '/checkout/done'],
  ])('leaves the page to React for %s', (_, session, url) => {
    if (session) localStorage.setItem(SESSION, session);
    boot(url);
    expect(firstPaintShown()).toBe(false);
  });

  it('comes off <html> once React draws', () => {
    localStorage.setItem(SESSION, 'r');
    boot(root);
    endFirstPaint();
    expect(html.hasAttribute(FIRST_PAINT_ATTRIBUTE)).toBe(false);
    expect(html.hasAttribute(MAP_STYLE_ATTRIBUTE)).toBe(false);
    expect(SHAPE_ROOT_ATTRIBUTES).toEqual(
      expect.arrayContaining([
        ...Object.values(BILLING_SHAPE_ATTRIBUTES),
        ...Object.values(PLACES_SHAPE_ATTRIBUTES),
        ...Object.values(PLACES_ROWS_ATTRIBUTES),
      ]),
    );
    for (const attribute of SHAPE_ROOT_ATTRIBUTES) expect(html.hasAttribute(attribute)).toBe(false);
  });
});

/** The Billing shape the script put on <html>. */
const billingShape = () =>
  Object.fromEntries(
    Object.entries(BILLING_SHAPE_ATTRIBUTES).map(([axis, attribute]) => [
      axis,
      html.getAttribute(attribute),
    ]),
  );

describe("first paint script: Billing's shape", () => {
  it('names the Billing shape remembered for the club this device opened last', () => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
    localStorage.setItem(
      clubShapeKey('billing', 'club-1'),
      JSON.stringify({ plan: 'none', notice: null, offer: 'paid' }),
    );
    localStorage.setItem(
      clubShapeKey('billing', 'club-2'),
      JSON.stringify({ plan: 'trial', notice: 'trialEnding', offer: null }),
    );
    boot(`${root}#/billing`);
    expect(billingShape()).toEqual({ plan: 'none', notice: null, offer: 'paid' });
    endFirstPaint();
    localStorage.setItem(CLUB_SHAPE_CLUB, 'club-2');
    boot(`${root}#/billing`);
    expect(billingShape()).toEqual({ plan: 'trial', notice: 'trialEnding', offer: null });
  });

  it.each([
    ['nothing remembered', null],
    ['an unreadable shape', '{not json'],
    ['values it does not know', JSON.stringify({ plan: 'gold', notice: 'x', offer: 1 })],
  ])("names the first visit's shape (a paid plan, no notice) for %s", (_, stored) => {
    localStorage.setItem(SESSION, 'r');
    if (stored !== null) {
      localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
      localStorage.setItem(clubShapeKey('billing', 'club-1'), stored);
    }
    boot(`${root}#/billing`);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe('billing');
    expect(billingShape()).toEqual(BILLING_FIRST_VISIT);
  });
});

/** The Stands and zones shape the script put on <html>. */
const placesShape = () =>
  Object.fromEntries(
    Object.entries({ ...PLACES_SHAPE_ATTRIBUTES, ...rowsOf(PLACES_ROWS_ATTRIBUTES) }).map(
      ([axis, attribute]) => [axis, html.getAttribute(attribute)],
    ),
  );
const rowsOf = (rows: typeof PLACES_ROWS_ATTRIBUTES) => ({
  standRows: rows.stands,
  zoneRows: rows.zones,
});

describe("first paint script: Stands and zones' shape", () => {
  it("names Stands and zones' kept shape for the club opened last", () => {
    localStorage.setItem(SESSION, 'r');
    rememberPlacesShape('club-1', { admin: false, stands: 0, zones: 5 });
    boot(`${root}#/stands`);
    expect(placesShape()).toEqual({
      role: 'member',
      stands: 'none',
      zones: 'some',
      standRows: '0',
      zoneRows: '5',
    });
  });

  it.each([
    ['nothing kept', null],
    ['an unreadable shape', '{not json'],
    ['values it does not know', JSON.stringify({ admin: 'yes', stands: -1, zones: 1.5 })],
  ])("names the first visit's shape for %s", (_, stored) => {
    localStorage.setItem(SESSION, 'r');
    if (stored !== null) {
      localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
      localStorage.setItem(clubShapeKey('places', 'club-1'), stored);
    }
    boot(`${root}#/stands`);
    expect(placesShape()).toEqual({
      role: 'admin',
      stands: 'some',
      zones: 'some',
      standRows: String(PLACES_FIRST_VISIT.stands),
      zoneRows: String(PLACES_FIRST_VISIT.zones),
    });
  });
});
