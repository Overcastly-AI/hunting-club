// The Map tab's chrome (docs/DESIGN.md "Map chrome") on a 390 x 844 phone: the coverage budget
// in each state, the one top pill and its card, the icon stack, the sheet's detents, auto-hide
// and stand labels. Jest has no layout, so each piece's rect comes from what it rendered: its
// position and size styles, and for the pieces sized by their words (the pill, the footer) the
// shared text-width estimate of the words it drew.
import { type ReactNode, useMemo, useState } from 'react';
import {
  BASEMAP_LAYER_IDS,
  BASEMAP_LAYERS,
  BASEMAPS,
  basemapThumbName,
  buildMapStyle,
  chooseBasemap,
  chooseMapStyle,
  mapStyleIdOf,
  DEFAULT_LAYER_CHOICES,
  type LayerChoices,
  EDIT_MENU,
  edgeDashes,
  creditLine,
  creditWords,
  CREDIT_WORDS,
  mapCredits,
  layerAttribution,
  layerInfoLabel,
  layerInfoLines,
  LEGEND_WORDS,
  MAP_DATA_WORDS,
  NEEDS_SIGNAL_BADGE,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
  MAP_RESET_CAMERA,
  polygonBounds,
  propertyLinePolygon,
  PUBLIC_LAND_LAYERS,
  switchOverlay,
  OPACITY_STEPS,
  OPACITY_STEP_LABELS,
  ASK_FOR_A_HAND,
  BACK_TO_LAYERS,
  RESET_LAYERS,
} from '@huntclub/shared';
import { propertyLineLayers, ZONE_OCCUPIED_PROP } from '@huntclub/shared/clubLayers';
import {
  zoneOutline,
  mapPictures,
  darkTheme,
  stylePictures,
  fontSize,
  fontWidth,
  formatCoverage,
  isShortWindow,
  UI_BORDER_WIDTH,
  UI_FONT_FACES,
  UI_MIN_TEXT,
  uiColorName,
  uiThemes,
  mapChrome,
  MOBILE_TAB_BAR_HEIGHT,
  SHEET_TOGGLE,
  sheetPeek,
  STAND_PICKER,
  measureCoverage,
  textWidth,
  type CoverageReport,
  sharedMark,
  surfaceTheme,
  themes,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  type Rect,
  type AppThemePreference,
  type ThemeName,
  type SheetDetent,
  FOOTER_ROW,
  PILL_BOTTOM,
} from '@huntclub/design';
import { CheckInMode, type LatLon } from '@huntclub/mesh';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, StyleSheet, processColor } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { HUNTER_NAMES, heardOccupancy } from '../../test-utils/checkInFixtures';
import { standInCheckIn } from '../../screenshot/standIns';
import { SCREENSHOT_DM, SCREENSHOT_GROUND } from '../../screenshot/sample';
import { SCREENSHOT_ZONE_ONLY, screenshotZoneOnlyMapData } from '../../screenshot/sampleRadio';
import { MAP_SHOTS } from '../../screenshot/shotStates';
import { CheckInRadioContext, type CheckInRadio } from '../../checkin/CheckInRadio';
import { ClubGroundContext, PropertySelectionContext } from '../../club/ClubProvider';
import { ClubEntitlementContext } from '../../club/entitlement';
import type { ClubGround } from '../../club/store';
import { tabBarHeight } from '../../navigation/tabBarLayout';
import { sizes, spacing } from '../../theme';
import { migrate, migrations, type SqlDatabase } from '../../db';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { createMapDataStore } from '../dataSource';
import { baseOf } from '../basemaps';
import { REGION_START } from '../useMapOpening';
import { BASEMAP_THUMBS } from '../basemapThumbs';
import { CENTER_ON_ME_ZOOM, boundsAround, groundPoint } from '../geo';
import type { MapPack } from '../mapPacks';
import { NOW, hunterFixture, openStandFixture } from '../../test-utils/mapFixtures';
import { hitHeight, slopOf } from '../../test-utils/a11yAudit';
import {
  colorsOnScreen,
  inTheme,
  mapPictureColors,
  offThemeColors,
} from '../../test-utils/themeAudit';
import { floatingContrast, offRedLight } from '@huntclub/design/testing';
import { TabBarMapSurface } from '../../navigation/tabBarTheme';
import {
  COMPASS_HEIGHT,
  COMPASS_INSET,
  COMPASS_WIDTH,
  COMPASS_WORDS,
} from '../components/MapCompass';
import {
  CONTROL_LABELS,
  CONTROL_SHORT_LABELS,
  GROUP_CELL,
  GROUP_WIDTH,
  groupSurface,
  RESET_HINT,
} from '../components/MapControls';
import { recentLabel } from '../components/layers/layersWords';
import { DOWNLOAD_THIS_AREA } from '../components/DownloadAreaSheet';
import { FOOTER_GAP } from '../components/MapFooter';
import { NOT_SAVED } from '../components/NotSavedHint';
import { HALO_STEPS } from '../components/MapLabel';
import { PARTY_LINK } from '../components/MapPillCard';
import { SCALE_BACKING, SCALE_LABEL_GAP } from '../components/ScaleBar';
import { MapScreen, type MapScreenProps } from '../MapScreen';
import { ClubMapEditor } from '../../club/edit/ClubMapEditor';
import { editCopy } from '../../club/edit/copy';
import { joinClubFromLink, syncClub } from '../../club/sync';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import type { MapData } from '../types';
import { HELP_AUDIENCE_TEXT } from '../../domain/audience';
import { chatStore } from '../../chat/chatStore';
import { shapeOverlay } from '../../chat/shapeOverlay';
import { shapeCopy } from '../../chat/shapes';
import { CREEK_ROUTE, DALE_ROUTE_ITEM } from '../../test-utils/chatFixtures';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { ASK_FOR_A_HAND_SHORT } from '../../safety/wording';
import { router } from 'expo-router';
import { CHANGE_MODE } from '../../checkin/modes';
import { CHECK_IN_ROUTE } from '../../checkin/routes';
import { radioCopy } from '../../radio/copy';
import { PAIR_RADIO_ROUTE } from '../../radio/routes';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), push: jest.fn() } }));
// The phone's database, fresh for each test (the layer choices the Map tab keeps).
const mockDb: { current: SqlDatabase | null } = { current: null };
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb.current }));
beforeEach(async () => {
  mockDb.current = createTestDatabase();
  await migrate(mockDb.current, migrations);
});
// The areas saved on this phone and your position (a fix by default), for each test to change.
type SavedPack = Pick<MapPack, 'bounds' | 'downloadedAt' | 'source' | 'status'>;
const mockSaved: { packs: SavedPack[] } = { packs: [] };
jest.mock('../useMapPacks', () => ({
  useMapPacks: () => ({
    packs: mockSaved.packs,
    progress: {},
    start: jest.fn(),
    remove: jest.fn(),
  }),
  useSavedMaps: () => mockSaved.packs,
}));
const YOUR_FIX = { lat: 40.8, lon: -77.86 };
/** An area downloaded yesterday of the basemap the map opens on, around the tests' map. */
const SAVED: SavedPack = {
  bounds: [-78, 40.7, -77.7, 40.9],
  downloadedAt: NOW - 86_400_000,
  source: BASEMAPS[baseOf(DEFAULT_LAYER_CHOICES.basemap)].source,
  status: 'complete',
};
const mockLocation = {
  position: YOUR_FIX as LatLon | null,
  locate: jest.fn(async (): Promise<LatLon | null> => null),
};
jest.mock('../useYourLocation', () => ({ useYourLocation: () => mockLocation }));
beforeEach(() => {
  mockSaved.packs = [];
  mockLocation.position = YOUR_FIX;
  mockLocation.locate.mockReset().mockResolvedValue(null);
});
// The phone's cached forecast: wind and temperature, as the strip reads them.
jest.mock('../../weather/useConditions', () => ({
  useConditions: () => ({
    windMph: 6,
    windFromDeg: 315,
    temperatureF: 34,
    updated: null,
    updatedSpoken: null,
  }),
}));
/** An iPhone 15 held upright (the status bar and the home indicator), or on its side (the notch). */
const UPRIGHT = { width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const ON_ITS_SIDE = {
  width: 852,
  height: 393,
  insets: { top: 0, bottom: 21, left: 59, right: 59 },
};
const mockInsets = { ...UPRIGHT.insets };
const mockWindow = { width: UPRIGHT.width, height: UPRIGHT.height, scale: 3, fontScale: 1 };
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

let SCREEN = { width: UPRIGHT.width, height: UPRIGHT.height };
/** The tab scene: the screen down to the top of the tab bar. */
let SCENE = SCREEN;
/** The map, for the budget: between the status bar and the tab bar. */
let MAP: Rect = { x: 0, y: 0, ...SCREEN };
/** Holds the phone one way up: its window, safe-area insets, tab scene and map. */
function hold(phone: typeof UPRIGHT) {
  Object.assign(mockInsets, phone.insets);
  Object.assign(mockWindow, { width: phone.width, height: phone.height });
  SCREEN = { width: phone.width, height: phone.height };
  // On its side the tab bar is the short one (the web's rule): one tap target over the inset.
  const short = isShortWindow(phone.width, phone.height);
  SCENE = {
    width: SCREEN.width,
    height: SCREEN.height - tabBarHeight({ fontScale: 1, bottomInset: mockInsets.bottom, short }),
  };
  MAP = { x: 0, y: mockInsets.top, width: SCENE.width, height: SCENE.height - mockInsets.top };
}
hold(UPRIGHT);

const flat = (node: TestInstance) =>
  (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
const num = (value: unknown) => (typeof value === 'number' ? value : 0);
/** The words a Text drew, its nested Texts included. */
const textOf = (node: TestInstance): string =>
  [node.props.children]
    .flat()
    .map((child: unknown) =>
      typeof child === 'string' || typeof child === 'number'
        ? String(child)
        : child && typeof child === 'object' && 'props' in child
          ? textOf(child as TestInstance)
          : '',
    )
    .join('');
const byId = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });

/** The pill's words (the touch column's 14/500). */
const PILL_TEXT = uiThemes.dark.text.pill;

/**
 * The pill: at its wrapper's corner, as wide as what it shows (at most 300), 40 tall (redesign
 * spec 6.8; its 48 px hit area reaches past the drawn box and covers nothing). The emulator's
 * shoot measures the wrapper's own box, so at rest the wrapper hugs the pill (no fixed width):
 * a fixed width there counted 767 px of empty wrapper on a phone on its side (31% at rest).
 */
function pillRect(): Rect {
  const wrapper = flat(byId('map-chrome-pill'));
  const pill = byId('map-pill');
  const { paddingHorizontal, gap, borderWidth, minHeight, maxWidth } = flat(pill);
  const height = num(minHeight);
  if (typeof wrapper.width === 'number')
    return { x: num(wrapper.left), y: num(wrapper.top), width: wrapper.width, height };
  const [name, next] = pill.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const words = (text: string) => textWidth(text, PILL_TEXT.size, fontWidth.normal);
  const { dot, nameMax, icon } = mapChrome.pill;
  // The dot, the name (at most nameMax), the 1 px divider, the icon and the time, 4 gaps apart.
  const parts = dot + Math.min(nameMax, words(name!)) + num(borderWidth) + icon + words(next!);
  const width = 2 * num(paddingHorizontal) + 2 * num(borderWidth) + 4 * num(gap) + parts;
  return {
    x: num(wrapper.left),
    y: num(wrapper.top),
    width: Math.min(num(maxWidth), num(wrapper.maxWidth), width),
    height,
  };
}

/** The compass: one group cell on its own, at its wrapper's corner. */
function compassRect(): Rect {
  const wrapper = flat(byId('map-chrome-compass'));
  return {
    x: SCENE.width - num(wrapper.right) - COMPASS_WIDTH,
    y: num(wrapper.top),
    width: COMPASS_WIDTH,
    height: COMPASS_HEIGHT,
  };
}

/** The icon group: its 48 px cells, hairlines inside, from the right edge. */
function stackRect(): Rect {
  const wrapper = flat(byId('map-chrome-stack'));
  const cells = byId('map-chrome-stack').queryAll(
    (n) => n.props.accessibilityRole === 'button' && typeof n.type === 'string',
  ).length;
  return {
    x: SCENE.width - num(wrapper.right) - GROUP_WIDTH,
    y: num(wrapper.top),
    width: GROUP_WIDTH,
    height: cells * GROUP_CELL.height + 2 * UI_BORDER_WIDTH,
  };
}

/**
 * The footer: the scale bar and its length on their backing, and the credit on one 24 px line,
 * above the peek. Its wrapper hugs the line (no right edge), so the emulator's shoot measures
 * just the line.
 */
function footerRect(): Rect {
  const wrapper = flat(byId('map-chrome-footer'));
  expect(wrapper.right).toBeUndefined();
  const footer = byId('map-chrome-footer');
  const bar = footer.queryAll((n) => n.type === 'View' && typeof flat(n).width === 'number')[0]!;
  const [label, credit] = footer.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const words = (text: string) => textWidth(text, fontSize.mapLabelMin, fontWidth.markerDetail);
  const height = mapChrome.footer.height;
  // The scale's backing reaches `pad` px left of the bar and past its length.
  const { pad } = SCALE_BACKING;
  return {
    x: num(wrapper.left) - pad,
    y: SCENE.height - num(wrapper.bottom) - height,
    width:
      pad +
      num(flat(bar).width) +
      SCALE_LABEL_GAP +
      words(label!) +
      pad +
      FOOTER_GAP +
      words(credit!),
    height,
  };
}

/**
 * The sheet: from its top, moved down by its detent, to its `bottom` (the tab bar's top on the
 * Map tab); the width it was given.
 */
function sheetRect(id = 'map-chrome-sheet', bottom = SCENE.height): Rect {
  const style = flat(byId(id));
  const translate = (style.transform as { translateY: number }[])[0]!.translateY;
  const y = num(style.top) + translate;
  const x = num(style.left);
  const width = typeof style.width === 'number' ? style.width : SCENE.width - x - num(style.right);
  return { x, y, width, height: bottom - y };
}

/**
 * The legend chip, bottom left over the footer line, from its wrapper's corner. Folded, one 48 px
 * line as wide as its strip, its name, its note and its chevron (gaps between); open, `width`
 * wide, its 48 px header over the stops, which scroll past `listHeight`.
 */
function legendRect(): Rect {
  const wrapper = flat(byId('map-chrome-legend'));
  const chip = byId('map-chrome-legend');
  const { strip, width: openWidth, listHeight } = mapChrome.legend;
  const words = (text: string) => textWidth(text, fontSize.mapLabelMin, fontWidth.markerDetail);
  const stops = chip.queryAll(
    (n) => n.props.testID === 'legend-stop' && typeof n.type !== 'string',
  );
  let width: number;
  let height: number = mapChrome.legend.line;
  if (stops.length) {
    const lineHeight = num(flat(within(stops[0]!).getAllByText(/./)[0]!).lineHeight);
    width = openWidth;
    height = sizes.minTapTarget;
    height +=
      spacing.xs +
      Math.min(listHeight, stops.length * lineHeight + (stops.length - 1) * spacing.xs);
  } else {
    // Folded, the chip is its line: the strip's squares and its words.
    const texts = chip.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
    const swatches = within(chip).getAllByTestId('legend-swatch', { includeHiddenElements: true });
    width =
      swatches.length * strip +
      2 * sizes.hairline +
      texts.reduce((sum, text) => sum + words(text), 0) +
      uiThemes.dark.control.badgeIcon +
      (texts.length + 1) * spacing.sm +
      2 * (mapChrome.legend.head.pad + UI_BORDER_WIDTH);
  }
  return {
    x: num(wrapper.left),
    y: SCENE.height - num(wrapper.bottom) - height,
    width: Math.min(width, num(wrapper.maxWidth)),
    height,
  };
}

/**
 * The "From chat with" plate under the pill: as tall as the pill, as wide as its diamond, its
 * words (at most the room beside the stack) and its Hide button, with the plate's padding and gaps.
 */
function bannerRect(): Rect {
  const plate = byId('shape-overlay');
  const at = flat(plate);
  const label = uiThemes.dark.text.pill;
  const words = (text: string) => textWidth(text, label.size, fontWidth.normal);
  const [text] = plate.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const hide = within(plate).getByRole('button');
  const button = 2 * num(flat(hide).paddingHorizontal) + words(shapeCopy.hide);
  const inner =
    sharedMark.pin + Math.min(words(text!), num(at.maxWidth)) + button + 2 * num(at.gap);
  return {
    x: num(at.left),
    y: num(at.top),
    width: Math.min(num(at.maxWidth), num(at.paddingLeft) + inner + num(at.paddingRight)),
    height: num(at.minHeight),
  };
}

/**
 * The "Not saved for no-signal use" line, in the legend's slot over the footer line: its two
 * phrases in 13 px map text, a footer gap apart, one footer line tall.
 */
function notSavedRect(): Rect {
  const wrapper = flat(byId('map-chrome-offline'));
  const words = (text: string) => textWidth(text, fontSize.mapLabelMin, fontWidth.markerDetail);
  const height = mapChrome.footer.height;
  return {
    x: num(wrapper.left),
    y: SCENE.height - num(wrapper.bottom) - height,
    width: Math.min(
      num(wrapper.maxWidth),
      words(NOT_SAVED) + FOOTER_GAP + words(DOWNLOAD_THIS_AREA),
    ),
    height,
  };
}

/** Every piece of chrome on the map: the faded ones count only while they show. */
function coverage(): CoverageReport {
  const shown = (id: string) => num(flat(byId(id)).opacity ?? 1) > 0;
  const legend = screen.queryByTestId('map-chrome-legend', { includeHiddenElements: true });
  const notSaved = screen.queryByTestId('map-chrome-offline', { includeHiddenElements: true });
  const rects = [
    shown('map-chrome-pill') ? pillRect() : null,
    shown('map-chrome-stack') ? stackRect() : null,
    shown('map-chrome-compass') ? compassRect() : null,
    shown('map-chrome-footer') ? footerRect() : null,
    legend && shown('map-chrome-legend') ? legendRect() : null,
    notSaved && shown('map-chrome-offline') ? notSavedRect() : null,
    screen.queryByTestId('shape-overlay') ? bannerRect() : null,
    sheetRect(),
  ].filter((r): r is Rect => r !== null);
  return measureCoverage(MAP, rects, SCREEN.width);
}

const heard = (minutesAgo: number): MapData['mesh'] => ({
  radioConnected: true,
  radioCount: 3,
  lastHeardAt: NOW - minutesAgo * 60_000,
});

/** A club member's radio: nobody checked in, or checked in at a stand. */
function clubRadio(checkedIn = false): CheckInRadio {
  return {
    audience: 'club',
    graceMinutes: 30,
    club: {
      stands: [{ meshId: 1, name: 'Ridge Stand', position: openStandFixture.position }],
      zones: [],
      ...heardOccupancy(),
    },
    checkIns: {
      current: checkedIn
        ? {
            placement: { mode: CheckInMode.Stand, standId: 1, pin: openStandFixture.position },
            messageId: 1,
            checkedInAt: NOW - 40 * 60_000,
            modeSince: NOW - 40 * 60_000,
          }
        : null,
      on: () => () => undefined,
    } as unknown as CheckInRadio['checkIns'],
  };
}

const STANDS = [
  openStandFixture,
  { ...openStandFixture, id: 'b', name: 'Big Oak Ladder', position: { lat: 40.8, lon: -77.8498 } },
];

/** The club's first property's line, around the map's opening centre. */
const HOME_LINE = propertyLinePolygon([
  [-77.866, 40.804],
  [-77.854, 40.804],
  [-77.854, 40.796],
  [-77.866, 40.796],
]);

/**
 * The club's property around the map's opening centre, and one zone inside it, as a member's
 * phone has them saved (the Map tab reads them from ClubProvider).
 */
const GROUND: ClubGround = {
  properties: [{ id: 'home', name: 'Home Farm', boundary: HOME_LINE, synced: true }],
  zones: [
    {
      id: 'north',
      name: 'North 40',
      boundary: propertyLinePolygon([
        [-77.864, 40.803],
        [-77.856, 40.803],
        [-77.856, 40.801],
        [-77.864, 40.801],
      ]),
      synced: true,
    },
  ],
};

/**
 * Where the map opens in these tests, unless a test lets it open on the property: a zoom out, just
 * below the one stand and zone names show from.
 */
const OPENING_ZOOM = mapChrome.labels.minZoom - 1;
const OPENING = { center: [-77.86, 40.8] as [number, number], zoom: OPENING_ZOOM };

/** The property picked on the map, kept as ClubProvider keeps it. */
function Selecting({ children }: { children: ReactNode }) {
  const [propertyId, selectProperty] = useState<string | null>(null);
  const value = useMemo(() => ({ propertyId, selectProperty }), [propertyId]);
  return (
    <PropertySelectionContext.Provider value={value}>{children}</PropertySelectionContext.Provider>
  );
}

/** What a test asks of the map (each default as the destructuring in showMap says). */
type ShowMapOptions = {
  checkedIn?: boolean;
  mesh?: MapData['mesh'];
  stands?: MapData['openStands'];
  hunters?: MapData['hunters'];
  /** Hunters sharing zone only. */
  zoneOnly?: MapData['zoneOnly'];
  ground?: ClubGround | null;
  /** Null: no view asked for, so the map opens on the property. */
  initialView?: typeof OPENING | null;
  /** Layers asked for (as a screenshot shot asks). */
  layers?: LayerChoices;
  /** The radio's check-in state (a club member's, unless set). */
  radio?: CheckInRadio;
  /** The hunter's theme (Topo is Hunt Topo's light paper only in daylight). */
  theme?: AppThemePreference;
  /** The sheet's detent and the frame a screenshot shot asks for. */
  shot?: Pick<MapScreenProps, 'detent' | 'frame'>;
  /** Hears the theme the map gives the tab bar under it (TabBarMapSurface). */
  onTabBarTheme?: (theme: ThemeName | null) => void;
};

/** What the map reads from the app around it: a paid club, its ground, the radio, the tab bar. */
function MapProviders({
  ground,
  radio,
  onTabBarTheme,
  children,
}: Required<Pick<ShowMapOptions, 'ground' | 'radio'>> &
  Pick<ShowMapOptions, 'onTabBarTheme'> & { children: ReactNode }) {
  return (
    <ClubEntitlementContext.Provider
      value={{ clubId: 'c1', clubName: 'Pine Ridge Hunt Club', featuresUntil: NOW + 1e9 }}
    >
      <ClubGroundContext.Provider value={ground}>
        <Selecting>
          <CheckInRadioContext.Provider value={radio}>
            <TabBarMapSurface.Provider value={onTabBarTheme ?? (() => undefined)}>
              {children}
            </TabBarMapSurface.Provider>
          </CheckInRadioContext.Provider>
        </Selecting>
      </ClubGroundContext.Provider>
    </ClubEntitlementContext.Provider>
  );
}

async function showMap({
  checkedIn = false,
  mesh = heard(1),
  stands = [openStandFixture],
  hunters = [hunterFixture(0, { heardAt: NOW - 2 * 60_000 })],
  zoneOnly,
  ground = null,
  initialView = OPENING,
  layers,
  radio = clubRadio(checkedIn),
  theme = 'dark',
  shot = {},
  onTabBarTheme,
}: ShowMapOptions = {}) {
  const store = createMapDataStore({
    hunters,
    openStands: stands,
    mesh,
    ...(zoneOnly ? { zoneOnly } : {}),
  });
  const rendered = await render(
    await inTheme(
      <MapProviders ground={ground} radio={radio} onTabBarTheme={onTabBarTheme}>
        <MapScreen
          dataSource={store}
          {...(initialView ? { initialView } : {})}
          {...(layers ? { layers } : {})}
          {...shot}
        />
      </MapProviders>,
      theme,
    ),
  );
  await screen.findByText('Pine Ridge Hunt Club');
  await fireEvent(screen.getByTestId('map-screen'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...SCENE } },
  });
  // Reduce motion settles (the fades and the sheet are instant under it).
  await act(async () => undefined);
  return rendered;
}

const region = (
  over: Partial<{
    center: [number, number];
    zoom: number;
    bearing: number;
    userInteraction: boolean;
  }> = {},
) => ({
  nativeEvent: {
    center: [-77.86, 40.8],
    zoom: OPENING_ZOOM,
    bearing: 0,
    pitch: 0,
    animated: false,
    userInteraction: true,
    ...over,
  },
});
const map = () => screen.getByTestId('map');

/**
 * A screen reader's swipe up (increment) or down (decrement) on the sheet's grabber zone. Called
 * on the handler itself: the zone's pan handlers decline touches, so Testing Library would skip
 * the event, but a screen reader's action reaches it.
 */
const swipe = (actionName: 'increment' | 'decrement') =>
  act(() =>
    screen
      .getByTestId('map-sheet-handle')
      .props.onAccessibilityAction({ nativeEvent: { actionName } }),
  );

/** Measured in each state, for the PR's coverage table. */
const measured: Record<string, string> = {};

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  // A fixed day, so the pill's next time and the overdue alert never hang on when CI runs;
  // the clock still runs from it, as Testing Library's waits need.
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  console.log(
    `Map chrome coverage (map between the status bar and the tab bar):\n` +
      Object.entries(measured)
        .map(([state, value]) => `  ${state}: ${value}`)
        .join('\n'),
  );
});

/** Ask for a Hand: its name, with who it pings as its hint (never worded like an emergency). */
function askForHand() {
  const ask = screen.getByRole('button', { name: ASK_FOR_A_HAND });
  expect(ask.props.accessibilityHint).toBe(HELP_AUDIENCE_TEXT.club);
  return ask;
}

/** The footer's credit as drawn: its lines joined (the shared fitCredit's, at this map's width). */
const footerCredit = () =>
  screen
    .queryAllByTestId('map-credit', { includeHiddenElements: true })
    .map((line) => line.props.children as string)
    .join(' ');

describe('the coverage budget (25% of the map at rest)', () => {
  it.each([
    ['at rest', {}],
    ['checked in', { checkedIn: true }],
    ['quiet mesh', { mesh: heard(15) }],
    ['with the property line and zones', { ground: GROUND }],
  ] as const)('%s', async (state, options) => {
    await showMap(options);
    const report = coverage();
    measured[state] = formatCoverage(report.fraction);
    expect(report.budget).toBe(mapChrome.budget.phone);
    expect(report.withinBudget).toBe(true);
  });

  it('sheet back at peek after opening it', async () => {
    await showMap();
    await swipe('increment');
    const half = coverage();
    measured['sheet half (not budgeted)'] = formatCoverage(half.fraction);
    expect(half.withinBudget).toBe(false);
    await swipe('decrement');
    const report = coverage();
    measured['sheet at peek'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('turned (the compass turns with it)', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 40 }));
    const report = coverage();
    measured['map turned, compass shown'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('counts the pieces it should: a wider pill would break it', async () => {
    await showMap();
    const at = coverage().fraction;
    const wide = measureCoverage(
      MAP,
      [{ ...pillRect(), width: 300, height: 48 * 4 }, stackRect(), footerRect(), sheetRect()],
      SCREEN.width,
    );
    expect(wide.fraction).toBeGreaterThan(at);
    expect(wide.withinBudget).toBe(false);
  });
});

describe('the top pill', () => {
  it('shows the mesh dot, the club and one next time, and drops the card on a tap', async () => {
    await showMap();
    const pill = screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ });
    expect(screen.getByText(/^Sunset (in \d|\d)/)).toBeTruthy();
    expect(flat(screen.getByTestId('mesh-dot')).backgroundColor).toBe(darkTheme.colors.fresh);
    // Sunset shows once: in the pill, not in the sheet too.
    expect(screen.queryAllByText(/sunset/i)).toHaveLength(1);
    await fireEvent.press(pill);
    expect(screen.getByTestId('map-pill-card')).toBeTruthy();
    for (const label of ['Sunrise', 'Sunset', 'Wind from', 'Temp']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('NW 6 mph')).toBeTruthy();
    expect(screen.getByText(/Mesh: 3 radios/)).toBeTruthy();
    expect(screen.getByRole('button', { name: PARTY_LINK })).toBeTruthy();
    // No legal shooting hours, no first or last light, anywhere.
    expect(screen.queryByText(/shooting|first light|last light/i)).toBeNull();
    await fireEvent.press(map());
    expect(screen.queryByTestId('map-pill-card')).toBeNull();
  });

  it('shows the overdue time while checked in, and Overdue at in the card', async () => {
    await showMap({ checkedIn: true });
    expect(screen.getByText(/^Overdue at \d/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ }));
    expect(screen.getByLabelText(/^Overdue at \d/)).toBeTruthy();
  });

  it('turns the dot to a gold ring when the mesh goes quiet, with no banner', async () => {
    await showMap({ mesh: heard(15) });
    // A ring, not a dot: quiet reads without colour too (MeshDot).
    const dot = flat(screen.getByTestId('mesh-dot'));
    expect([dot.borderColor, dot.backgroundColor]).toEqual([darkTheme.colors.warning, undefined]);
    expect(screen.queryByText(/where they were last heard/)).toBeNull();
  });

  it('sits on the HUD surface (the card at 92%), its hairline edge and a shadow', async () => {
    await showMap();
    const pill = flat(byId('map-pill'));
    expect([pill.backgroundColor, pill.borderColor, pill.boxShadow]).toEqual([
      uiThemes.dark.colors.hud,
      uiThemes.dark.colors['hud-border'],
      uiThemes.dark.effects['ui-shadow-lg'],
    ]);
    expect(pill.minHeight).toBe(uiThemes.dark.control.pill);
  });
});

describe('the top pill', () => {
  it('keeps the club name to one line, cut with an ellipsis, and speaks it whole', async () => {
    await showMap();
    const name = screen.getByText('Pine Ridge Hunt Club');
    expect([name.props.numberOfLines, name.props.ellipsizeMode]).toEqual([1, 'tail']);
    expect(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeTruthy();
  });

  it('has no duplicate chips: one pill, and Party only from its card', async () => {
    await showMap();
    expect(screen.queryAllByRole('button', { name: /^Pine Ridge Hunt Club/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: PARTY_LINK })).toBeNull();
  });
});

describe('the icon stack', () => {
  const stackNames = () =>
    byId('map-chrome-stack')
      .queryAll((n) => n.props.accessibilityRole === 'button' && typeof n.type === 'string')
      .map((n) => n.props.accessibilityLabel);

  it('is Layers, Reset the map and Fit property with spoken names, and no zoom buttons', async () => {
    await showMap();
    expect(stackNames()).toEqual([
      CONTROL_LABELS.layers,
      CONTROL_LABELS.reset,
      CONTROL_LABELS.fitProperty,
    ]);
    expect(screen.queryByRole('button', { name: /zoom/i })).toBeNull();
    // The compass sits under all three.
    expect(num(flat(byId('map-chrome-compass')).top)).toBeGreaterThanOrEqual(
      num(flat(byId('map-chrome-stack')).top) + 3 * GROUP_CELL.height,
    );
  });

  it('sits on the HUD surface with its hairline edge and a shadow', async () => {
    await showMap();
    const surface = byId('map-chrome-stack').queryAll(
      (n) => typeof n.type === 'string' && flat(n).backgroundColor === uiThemes.dark.colors.hud,
    );
    expect(surface.length).toBeGreaterThan(0);
    const box = flat(surface[0]!);
    expect([box.borderColor, box.boxShadow]).toEqual([
      uiThemes.dark.colors['hud-border'],
      uiThemes.dark.effects['ui-shadow-lg'],
    ]);
  });

  it('opens Layers with the basemaps and stands, hunters and scent; Fit property is not in it', async () => {
    await showMap();
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    expect(await screen.findByText('Map layers')).toBeTruthy();
    for (const name of ['Aerial', 'Topo']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    // Only the map control's.
    expect(screen.getAllByRole('button', { name: CONTROL_LABELS.fitProperty })).toHaveLength(1);
    for (const name of ['Stands', 'Hunters checked in']) {
      expect(screen.getByRole('switch', { name })).toBeTruthy();
    }
    // This club's zones have no outlines on the phone, so there is nothing to show or hide.
    expect(screen.queryByRole('switch', { name: 'Club zones' })).toBeNull();
  });
});

/**
 * The club's ground on the Map tab (every member, read only, offline): the property line in the
 * web's boundary style, and the zones dotted with their names placed by the shared rule.
 */
const paint = (id: string) => byId(`layer:${id}`).props.paint as Record<string, unknown>;
/** The zones' layers as the map stacks them, bottom first. */
const zoneLayers = () =>
  screen
    .getAllByTestId(/^layer:club-zones-/, { includeHiddenElements: true })
    .map((layer) => layer.props as { testID: string; type: string; layout?: object });

/** The property line's layers as the map stacks them, bottom first. */
const lineLayers = () =>
  screen
    .getAllByTestId(/^layer:club-line-/, { includeHiddenElements: true })
    .map((layer) => layer.props.testID as string);

describe("the club's property line and zones", () => {
  it('draws the line as the web does: the shared paint, bright over its whole dark casing', async () => {
    await showMap({ ground: GROUND });
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.dark.line);
    expect(lineLayers()).toEqual(['layer:club-line-casing', 'layer:club-line-stroke']);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
  });
});

describe("the club's property line and zones", () => {
  it('draws the zones as dashes over a light halo, and names them from the label zoom', async () => {
    await showMap({ ground: GROUND });
    // The dashes over the halo over the wash: under the halo they would not show.
    expect(zoneLayers().map((layer) => [layer.testID, layer.type])).toEqual([
      ['layer:club-zones-wash', 'fill'],
      ['layer:club-zones-halo', 'line'],
      ['layer:club-zones-dashes', 'line'],
    ]);
    // Dashes cut into geometry along each edge (edgeDashes) and drawn as a plain line, never a
    // line-dasharray or icons (neither drew on Android); each zoom shows the dashes laid for it.
    expect(byId('layer:club-zones-dashes').props.filter).toEqual([
      'all',
      ['>=', ['zoom'], ['get', 'minZoom']],
      ['<', ['zoom'], ['get', 'maxZoom']],
    ]);
    expect(paint('club-zones-dashes')).toEqual({
      'line-color': zoneOutline.color,
      'line-width': zoneOutline.width,
    });
    const outlines = byId('source:club-zones').props.data as GeoJSON.FeatureCollection;
    expect(outlines.features).toHaveLength(GROUND.zones.length);
    expect(byId('source:club-zones-dashes').props.data).toEqual({
      type: 'FeatureCollection',
      features: edgeDashes(
        outlines.features.map((zone) => zone.geometry as GeoJSON.Polygon),
        { dash: zoneOutline.dash, gap: zoneOutline.gap, zooms: zoneOutline.dashZooms },
      ),
    });
    for (const layer of zoneLayers()) expect(JSON.stringify(layer)).not.toMatch(/dasharray|icon/);
    expect(paint('club-zones-halo')).toEqual({
      'line-color': zoneOutline.halo.color,
      'line-width': zoneOutline.halo.width,
      'line-opacity': zoneOutline.halo.opacity,
    });
    // Wider than the dashes, so the halo shows either side of them.
    expect(zoneOutline.halo.width).toBeGreaterThan(zoneOutline.width);
    expect(paint('club-zones-wash')).toEqual({
      'fill-color': zoneOutline.color,
      'fill-opacity': zoneOutline.fillOpacity,
    });
    expect(screen.queryByTestId('zone-label')).toBeNull();
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    // The zone's name, and the property's with its acreage.
    const [zoneName, propertyName] = screen.getAllByTestId('zone-label');
    expect(zoneName).toHaveTextContent(/^(North 40)+$/);
    // (cut to the label's width where it runs long, the name first).
    expect(propertyName).toHaveTextContent(/^Home Farm · [\d,]+/);
  });
});

describe("the club's property line and zones", () => {
  it('gives a member nothing to edit: names take no taps, and no Add or Edit anywhere', async () => {
    await showMap({ ground: GROUND });
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    expect(screen.getAllByTestId('zone-label')[0]!.props.pointerEvents).toBe('none');
    // The property's name only picks it for Fit property: never an editor.
    expect(
      screen
        .queryAllByTestId('zone-button', { includeHiddenElements: true })
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Fit Home Farm']);
    const hidden = { includeHiddenElements: true };
    expect(screen.queryByLabelText(EDIT_MENU.open.name, hidden)).toBeNull();
    expect(screen.queryByText(EDIT_MENU.addZone, hidden)).toBeNull();
    expect(screen.queryByLabelText(EDIT_MENU.edit('North 40'), hidden)).toBeNull();
    expect(screen.queryAllByTestId('corner', hidden)).toEqual([]);
  });

  it("draws them in the chosen style's theme: Red light's reds in the dark app", async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Red light' }));
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.red.line);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
    expect(paint('club-zones-dashes')).toMatchObject({
      'line-color': mapPictures.red.zone.color,
    });
    expect(mapPictures.red.line).not.toEqual(mapPictures.dark.line);
  });

  it('on Topo draws the line the same, and the zones over their whole halo', async () => {
    await showMap({ ground: GROUND, theme: 'light' });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Topo' }));
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.light.line);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
    expect(paint('club-zones-dashes')).toMatchObject({ 'line-color': zoneOutline.color });
    expect(paint('club-zones-halo')).toMatchObject({
      'line-opacity': zoneOutline.onLight.haloOpacity,
    });
    // And back: the same two layers (TestFlight 2026-12-06: a halo coming and going renamed the
    // stroke's layer).
    await fireEvent.press(screen.getByRole('button', { name: 'Aerial' }));
    expect(lineLayers()).toEqual(['layer:club-line-casing', 'layer:club-line-stroke']);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
  });
});

describe("the club's property line and zones", () => {
  it('Fit property fits every property, or the one whose name was tapped', async () => {
    const EAST_LINE = propertyLinePolygon([
      [-77.854, 40.804],
      [-77.844, 40.804],
      [-77.844, 40.796],
      [-77.854, 40.796],
    ]);
    const east = { id: 'east', name: 'Pine Lease', boundary: EAST_LINE, synced: true };
    await showMap({ ground: { ...GROUND, properties: [...GROUND.properties, east] } });
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const fit = () => screen.getByRole('button', { name: CONTROL_LABELS.fitProperty });
    const fitted = () => fakeCamera.fitBounds.mock.calls.at(-1)[0];
    // Both lines drawn in the one layer.
    expect(byId('layer:club-line-stroke')).toBeTruthy();
    await fireEvent.press(fit());
    expect(fitted()).toEqual([-77.866, 40.796, -77.844, 40.804]);
    // A tap on a property's name picks it: the map fits it, and so does Fit property.
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    fakeCamera.fitBounds.mockClear();
    await fireEvent.press(screen.getByLabelText('Fit Pine Lease'));
    expect(fitted()).toEqual(polygonBounds(EAST_LINE));
    await fireEvent.press(fit());
    expect(fitted()).toEqual(polygonBounds(EAST_LINE));
    // Tapped again: all of them.
    await fireEvent.press(screen.getByLabelText('Pine Lease, selected. Show all properties'));
    await fireEvent.press(fit());
    expect(fitted()).toEqual([-77.866, 40.796, -77.844, 40.804]);
  });

  it('offers the zones switch, and Fit property frames the property line', async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    expect(await screen.findByRole('switch', { name: 'Club zones' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('switch', { name: 'Club zones' }));
    expect(
      screen.queryByTestId('layer:club-zones-dashes', { includeHiddenElements: true }),
    ).toBeNull();
    expect(byId('layer:club-line-stroke')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.fitProperty }));
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    expect(fakeCamera.fitBounds.mock.calls.at(-1)[0]).toEqual(polygonBounds(HOME_LINE));
  });
});

describe("the club's property line and zones", () => {
  it('fades the zones with the opacity steps of an overlay that is on', async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    // On by default, so its Low, Medium, Full show under its row, Full chosen.
    const row = within(await screen.findByTestId('layer-row-areas'));
    expect(row.getByRole('tab', { name: 'Full' })).toHaveProp('accessibilityState', {
      selected: true,
    });
    await fireEvent.press(row.getByRole('tab', { name: 'Low' }));
    expect(paint('club-zones-wash')['fill-opacity']).toBeCloseTo(
      zoneOutline.fillOpacity * OPACITY_STEP_VALUES.low,
    );
    expect(paint('club-zones-dashes')['line-opacity']).toBe(OPACITY_STEP_VALUES.low);
    // Off, the steps go.
    await fireEvent.press(screen.getByRole('switch', { name: 'Club zones' }));
    expect(within(byId('layer-row-areas')).queryByRole('tab', { name: 'Low' })).toBeNull();
  });
});

describe("the club's property line and zones", () => {
  it("draws the screenshot mode's zone-only shot: what the club sees of us, and Dale's zone occupied", async () => {
    // The shot's own stand-ins and sample data, as the screenshot mode puts them under the map.
    const radio = standInCheckIn();
    radio.setCheckedIn(true, 'zone');
    const data = screenshotZoneOnlyMapData(NOW);
    await showMap({
      radio,
      ground: SCREENSHOT_GROUND,
      hunters: data.hunters,
      zoneOnly: data.zoneOnly,
      stands: data.openStands,
    });
    // The words the shot waits for, on the map sheet raised to half (the shot's detent).
    expect(MAP_SHOTS['zone-only'].state.detent).toBe('half');
    await swipe('increment');
    expect(screen.getByText(MAP_SHOTS['zone-only'].onScreen)).toBeTruthy();
    // Dale in Out now by his zone, never as a dot.
    expect(
      screen.getByLabelText(
        new RegExp(`^${SCREENSHOT_DM.name}, ${SCREENSHOT_ZONE_ONLY.hunter.zone}`),
      ),
    ).toBeTruthy();
    // His zone carries the stronger wash.
    const zones = byId('source:club-zones').props.data as GeoJSON.FeatureCollection;
    expect(
      zones.features
        .filter((f) => f.properties?.[ZONE_OCCUPIED_PROP])
        .map((f) => f.properties?.name),
    ).toEqual([SCREENSHOT_ZONE_ONLY.hunter.zone]);
    expect(byId('layer:club-zones-occupied')).toBeTruthy();
  });
});

describe("the club's property line and zones", () => {
  it("frames the zone-only shot's occupied zone above its half sheet, not under it", async () => {
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const { frame, detent } = MAP_SHOTS['zone-only'].state;
    // His zone, whose shading and "Creek Bottom · occupied (Dale B.)" label the shot shows.
    const zone = SCREENSHOT_GROUND.zones.find((z) => z.name === SCREENSHOT_ZONE_ONLY.hunter.zone)!;
    expect(frame).toEqual(polygonBounds(zone.boundary));
    const fitted = async (at: SheetDetent) => {
      fakeCamera.fitBounds.mockClear();
      const { unmount } = await showMap({ ground: SCREENSHOT_GROUND, shot: { frame, detent: at } });
      const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
      await unmount();
      return { bounds, options };
    };
    const atPeek = await fitted('peek');
    const shot = await fitted(detent);
    expect(shot.bounds).toEqual(frame);
    expect(shot.options.duration).toBe(0);
    // Fitted into the map left open above the raised sheet.
    expect(shot.options.padding.bottom).toBeGreaterThan(atPeek.options.padding.bottom + 100);
  });
});

const openLayers = async () => {
  await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
  await screen.findByText('Map layers');
};
/** Whether a basemap's thumbnail is the chosen one. */
const chosen = (name: string) =>
  screen.getByRole('button', { name }).props.accessibilityState.selected as boolean;

describe('the Layers sheet', () => {
  it("keeps the hunter's choices on the phone: a restart (offline) opens as it was left", async () => {
    const { unmount } = await showMap();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: 'Topo' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Hunters checked in' }));
    expect(chosen('Topo')).toBe(true);
    // The switch turned off goes nowhere; one turned back on is Recent.
    await fireEvent.press(screen.getByRole('switch', { name: 'Hunters checked in' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Stands' }));
    await act(async () => {}); // the save lands
    await unmount();
    await showMap();
    await act(async () => {}); // the saved choices are read
    await openLayers();
    expect(chosen('Topo')).toBe(true);
    expect(screen.getByRole('switch', { name: 'Stands' })).toHaveProp('accessibilityState', {
      checked: false,
      disabled: false,
    });
    expect(
      screen.getByRole('togglebutton', { name: recentLabel('Hunters checked in') }),
    ).toBeTruthy();
    // Reset to default puts Hybrid and every switch back.
    await fireEvent.press(screen.getByRole('button', { name: RESET_LAYERS }));
    expect(chosen(BASEMAP_LAYERS[DEFAULT_LAYER_CHOICES.basemap].label)).toBe(true);
    expect(screen.getByRole('switch', { name: 'Stands' })).toHaveProp('accessibilityState', {
      checked: true,
      disabled: false,
    });
  });
});

describe('the Layers sheet', () => {
  // UAT 2026-12-05 (iPhone 15): Info and Back changed the sheet's height, so it jumped; Hybrid's
  // Map data ran to nine lines; the basemaps' Offline or Needs signal was plain text.
  it('keeps one sheet height across Info and Back, Map data to one line, and badges the basemaps', async () => {
    await showMap();
    await openLayers();
    const sheetHeight = () =>
      flat(screen.getAllByTestId('sheet', { includeHiddenElements: true }).at(-1)!).height;
    expect(sheetHeight()).toBe('88%');
    await fireEvent.press(
      screen.getByRole('button', { name: layerInfoLabel(OVERLAY_LAYERS.water) }),
    );
    expect(sheetHeight()).toBe('88%');
    await fireEvent.press(screen.getByRole('button', { name: BACK_TO_LAYERS }));
    expect(sheetHeight()).toBe('88%');
    // The title and Close sit over the scrolling rows, never inside them.
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
    const data = screen.getByTestId('map-data');
    expect(within(data).getByText(`Map data: ${creditLine(mapCredits(hybrid))}`)).toBeTruthy();
    expect(within(data).queryByText(layerAttribution(hybrid))).toBeNull();
    await fireEvent.press(within(data).getByRole('button', { name: MAP_DATA_WORDS.show }));
    expect(within(data).getByText(layerAttribution(hybrid))).toBeTruthy();
    await fireEvent.press(within(data).getByRole('button', { name: MAP_DATA_WORDS.hide }));
    expect(within(data).queryByText(layerAttribution(hybrid))).toBeNull();
    for (const name of ['Aerial', 'Topo', 'Hybrid']) {
      const thumb = screen.getByRole('button', { name });
      // The rows' Badge (its word spoken as its label), not plain text.
      expect(
        within(thumb).getByLabelText(/^(Offline|Needs signal)$/, { includeHiddenElements: true }),
      ).toBeTruthy();
    }
  });
});

describe('the Layers sheet', () => {
  it("gives each label the row's width: its badge sits on the second line, beside the source", async () => {
    await showMap();
    await openLayers();
    for (const id of ['scent', 'publicLand', 'hillshade', 'stands'] as const) {
      const layer = OVERLAY_LAYERS[id];
      const row = screen.getByRole('switch', { name: layer.label });
      const line = within(row).getByTestId(`layer-second-line-${id}`);
      // The badge and the source line share the second line, wrapping under it at large text.
      expect(within(line).getByText(layer.sourceLine)).toBeTruthy();
      expect(within(line).getByText(/^(Offline|Needs signal)$/)).toBeTruthy();
      expect(flat(line)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
      // The label alone on its line, never beside the badge, at the body size; the row a full target.
      const label = within(row).getByText(layer.label);
      expect(within(line).queryByText(layer.label)).toBeNull();
      expect(flat(label).fontSize).toBeGreaterThanOrEqual(16);
      expect(within(line).getByText(layer.sourceLine)).toHaveStyle({ fontSize: 13 });
      expect(num(flat(row).minHeight)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    }
  });

  it("opens a layer's Info with the catalog's words, and Back returns to the layers", async () => {
    await showMap();
    await openLayers();
    await fireEvent.press(
      screen.getByRole('button', { name: layerInfoLabel(OVERLAY_LAYERS.scent) }),
    );
    for (const line of layerInfoLines(OVERLAY_LAYERS.scent)) {
      expect(screen.getByText(line.text)).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: BACK_TO_LAYERS }));
    expect(await screen.findByRole('switch', { name: 'Stands' })).toBeTruthy();
  });

  it("shows each basemap's bundled still in the app's theme: Topo is Night Scout in the dark", async () => {
    await showMap();
    await openLayers();
    for (const id of BASEMAP_LAYER_IDS) {
      const name = basemapThumbName(id, 'dark');
      const [thumb] = screen.getAllByTestId(`basemap-thumb-${name}`, {
        includeHiddenElements: true,
      });
      expect(thumb!.props.source).toBe(BASEMAP_THUMBS[name]);
    }
    expect(basemapThumbName('topo', 'dark')).toBe('topo-nightScout');
  });
});

describe('the Layers sheet', () => {
  it('draws an overlay switched on into the map style, under everything the app adds over it', async () => {
    await showMap({ ground: GROUND });
    await openLayers();
    const style = () => map().props.mapStyle as { layers: { id: string }[] };
    const ids = (choices: LayerChoices) =>
      buildMapStyle(choices, { theme: 'dark', tileHost: null }).layers.map((l) => l.id);
    // The contours are Hybrid's own (drawn by default).
    expect(style().layers.map((l) => l.id)).toContain('contours-index');
    expect(style().layers.map((l) => l.id)).not.toContain('public-land');
    await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label }));
    // The shared catalog's style, public land in it.
    expect(style().layers.map((l) => l.id)).toEqual(
      ids(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true)),
    );
    expect(style().layers.map((l) => l.id)).toContain('public-land');
    // A live-only layer says so, and offers its opacity, Medium to start.
    const row = screen.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label });
    expect(within(row).getByText('Needs signal')).toBeTruthy();
    // (Club zones and the presets' overlays, also on, are at Full.)
    expect(screen.getAllByRole('tab', { name: 'Medium', selected: true })).toHaveLength(1);
    // The club's zones and line are layers the map adds over its style: the rasters stay under.
    expect(
      screen.getByTestId('layer:club-line-stroke', { includeHiddenElements: true }),
    ).toBeTruthy();
    // The credit names it (the footer fits it, or collapses it to its info button).
    expect(mapCredits(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true))).toContain('padus');
  });
});

describe('the Layers sheet', () => {
  it("switches Hybrid's places, roads and water off and on: the switch says what is drawn", async () => {
    await showMap();
    await openLayers();
    const drawn = () =>
      new Set((map().props.mapStyle as { layers: { id: string }[] }).layers.map((l) => l.id));
    const idsOf = (choices: LayerChoices) =>
      new Set(buildMapStyle(choices, { theme: 'dark' }).layers.map((l) => l.id));
    for (const id of ['labels', 'roads', 'water'] as const) {
      const toggle = () => screen.getByRole('switch', { name: OVERLAY_LAYERS[id].label });
      const checked = () => toggle().props.accessibilityState.checked as boolean;
      // Hybrid draws it, and its switch reads on (UI Director, 2026-12-06: they read off).
      expect(checked()).toBe(true);
      const own = [...idsOf(DEFAULT_LAYER_CHOICES)].filter(
        (layer) => !idsOf(switchOverlay(DEFAULT_LAYER_CHOICES, id, false)).has(layer),
      );
      expect(own.length).toBeGreaterThan(0);
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
      await fireEvent.press(toggle());
      expect(checked()).toBe(false);
      for (const layer of own) expect(drawn().has(layer)).toBe(false);
      await fireEvent.press(toggle());
      expect(checked()).toBe(true);
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
    }
  });
});

describe('the Layers sheet', () => {
  it('credits only the layers that are on: Hybrid names each source once', async () => {
    await showMap();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: 'Aerial' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    // The short credit (USGS, OpenMapTiles and OpenStreetMap, each once) does not fit beside the
    // scale on one line upright, so it collapses to "©" and the info button (never a second line:
    // UI Director's review, 2026-12-10), which lists every credit in full.
    expect(creditLine(mapCredits(DEFAULT_LAYER_CHOICES), 'short')).toBe(
      'USGS, © OpenMapTiles © OSM contributors',
    );
    expect(footerCredit()).toBe('');
    expect(screen.getByText(CREDIT_WORDS.mark, { includeHiddenElements: true })).toBeTruthy();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(
      screen.getByRole('button', { name: CREDIT_WORDS.button, includeHiddenElements: true }),
    );
    expect(alert).toHaveBeenCalledWith(
      CREDIT_WORDS.title,
      creditWords(mapCredits(DEFAULT_LAYER_CHOICES), 'full').join('\n'),
    );
    alert.mockRestore();
  });

  it('lists Night Scout and Red light by name and draws each whatever the app theme', async () => {
    await showMap();
    await openLayers();
    const name = () => (map().props.mapStyle as { name: string }).name;
    for (const style of ['Night Scout', 'Red light']) {
      await fireEvent.press(screen.getByRole('button', { name: style }));
      expect(name()).toBe(style);
      expect(screen.getByRole('button', { name: style, selected: true })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    expect(name()).toBe('Hunt Hybrid');
  });
});

const PUBLIC_LAND = OVERLAY_LAYERS.publicLand;
const legend = PUBLIC_LAND.legend!;
const turnOnPublicLand = async () => {
  await openLayers();
  await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
};
const chip = () => screen.queryByTestId('map-chrome-legend', { includeHiddenElements: true });

/** The chip's line (folded) or header (open): opens or folds it, and says so. */
const toggle = (open: boolean) => {
  const button = within(chip()!).getByTestId('legend-toggle', { includeHiddenElements: true });
  expect(button.props.accessibilityState).toEqual({ expanded: open });
  expect(button.props.accessibilityHint).toBe(
    open ? LEGEND_WORDS.fold(PUBLIC_LAND.label) : LEGEND_WORDS.open(PUBLIC_LAND.label),
  );
  return button;
};

/**
 * The legend sits bottom left, over the footer line: never on the scale bar or the credit. The
 * footer wraps to two lines on a narrow map: the legend rises with it.
 */
async function expectLegendOverTheFooter() {
  const at = flat(byId('map-chrome-legend'));
  const footer = flat(byId('map-chrome-footer'));
  expect(at.left).toBe(footer.left);
  expect(num(at.bottom)).toBe(num(footer.bottom) + mapChrome.footer.height + mapChrome.legend.gap);
  await fireEvent(byId('map-chrome-footer'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 2 * mapChrome.footer.height } },
  });
  expect(num(flat(byId('map-chrome-legend')).bottom)).toBe(
    num(footer.bottom) + 2 * mapChrome.footer.height + mapChrome.legend.gap,
  );
}

describe('public land and its legend', () => {
  it('draws PAD-US under the club, live only at Medium, and credits USGS PAD-US', async () => {
    await showMap({ ground: GROUND });
    await openLayers();
    const row = screen.getByRole('switch', { name: PUBLIC_LAND.label });
    expect(within(row).getByText('USGS PAD-US')).toBeTruthy();
    expect(within(row).getByText(NEEDS_SIGNAL_BADGE.label)).toBeTruthy();
    expect(chip()).toBeNull();
    await fireEvent.press(row);
    const style = map().props.mapStyle as { layers: { id: string }[] };
    expect(style.layers.map((l) => l.id)).toEqual(
      buildMapStyle(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true), {
        theme: 'dark',
      }).layers.map((l) => l.id),
    );
    expect(style.layers.map((l) => l.id)).toContain(PUBLIC_LAND_LAYERS.fill);
    expect(
      screen.getByTestId('layer:club-line-stroke', { includeHiddenElements: true }),
    ).toBeTruthy();
    // Its opacity starts at Medium (club zones, also on, at Full), and its row offers Legend.
    expect(screen.getAllByRole('tab', { name: 'Medium', selected: true })).toHaveLength(1);
    expect(screen.getByRole('button', { name: LEGEND_WORDS.show }).props.accessibilityHint).toBe(
      LEGEND_WORDS.showHint(PUBLIC_LAND.label),
    );
    // Too long for the phone's footer beside the scale on one line: "©" and an info button that
    // lists every credit, PAD-US among them.
    expect(footerCredit()).toBe('');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(
      screen.getByRole('button', { name: CREDIT_WORDS.button, includeHiddenElements: true }),
    );
    expect(alert).toHaveBeenCalledWith(
      CREDIT_WORDS.title,
      creditWords(
        mapCredits(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true)),
        'full',
      ).join('\n'),
    );
    expect(alert.mock.calls[0]![1]).toContain('USGS PAD-US');
    alert.mockRestore();
  });
});

describe('public land and its legend', () => {
  // UAT 2026-12-11 (runs 209-215): on Hybrid with public land on, Legend beside the steps
  // squeezed them until "Medium" broke as "Mediu / m". The steps take the row's whole width, each
  // label on one line, and Legend sits on its own line under them, every target 48 px.
  it("lays out public land's steps across the row, Legend under them, no step wrapping", async () => {
    const layers = switchOverlay(
      chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'),
      'publicLand',
      true,
    );
    await showMap({ ground: GROUND, layers });
    await openLayers();
    const steps = screen.getByTestId('layer-opacity-publicLand');
    const legend = screen.getByTestId('layer-legend-publicLand');
    // A column: the steps stretched across it, Legend at its start under them.
    const column = flat(steps.parent!);
    expect(column.flexDirection ?? 'column').toBe('column');
    expect(column.alignItems).toBe('stretch');
    expect(flat(steps).alignSelf).toBe('stretch');
    expect(flat(steps).flex).toBeUndefined();
    expect(flat(legend).alignSelf).toBe('flex-start');
    expect(steps.parent!.children.indexOf(legend)).toBeGreaterThan(
      steps.parent!.children.indexOf(steps),
    );
    // The steps share the row's whole width, nothing beside them, each an equal share (no
    // line cap: text outside the map may still grow and wrap at the largest text sizes, the
    // accessibility rule); every target 48 px, Legend's too.
    const tabs = OPACITY_STEPS.map((step) =>
      within(steps).getByRole('tab', { name: OPACITY_STEP_LABELS[step] }),
    );
    for (const tab of tabs) {
      expect(flat(tab).flex).toBe(1);
      expect(hitHeight(tab)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    }
    const [list] = steps.queryAll(
      (n) => n.props.accessibilityRole === 'tablist' && typeof n.type === 'string',
    );
    expect(flat(list!).alignSelf).toBe('stretch');
    const button = within(legend).getByRole('button', { name: LEGEND_WORDS.show });
    expect(hitHeight(button)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

describe('public land and its legend', () => {
  it('shows the legend folded to one line: its colours, its name and not a right to hunt', async () => {
    await showMap();
    await turnOnPublicLand();
    const shown = chip()!;
    const line = toggle(false);
    expect(within(line).getByText(PUBLIC_LAND.label)).toBeTruthy();
    expect(within(line).getByText('Not a right to hunt')).toBeTruthy();
    // One line drawn, a 48 px target, its colours a strip of small squares, no stops and no X
    // until opened.
    expect(flat(line).minHeight).toBe(mapChrome.legend.line);
    expect(hitHeight(line)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    const strip = within(line).getAllByTestId('legend-swatch', { includeHiddenElements: true });
    expect(strip.map((s) => flat(s))).toEqual(
      legend.stops.map((stop) => ({
        width: mapChrome.legend.strip,
        height: mapChrome.legend.strip,
        backgroundColor: stop.color,
      })),
    );
    expect(within(shown).queryAllByTestId('legend-stop', { includeHiddenElements: true })).toEqual(
      [],
    );
    expect(
      within(shown).queryByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    ).toBeNull();
    // 13 px on the HUD (mapChrome.legend.head), not left to a halo, so it reads over every
    // basemap in both themes (UAT 2026-12-05; its contrast is held in packages/design).
    const { head } = mapChrome.legend;
    const ui = uiThemes.dark;
    expect(flat(line)).toMatchObject({
      backgroundColor: ui.colors[head.surface],
      paddingHorizontal: head.pad,
    });
    const note = flat(within(line).getByText('Not a right to hunt'));
    expect(note).toMatchObject({ fontSize: 13, color: ui.colors[uiColorName(head.ink)] });
    expect(note.textShadowRadius).toBeUndefined();
    await expectLegendOverTheFooter();
  });
});

describe('public land and its legend', () => {
  it('opens to every class in words beside its colour, and folds again', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(toggle(false));
    const shown = chip()!;
    expect(toggle(true)).toBeTruthy();
    expect(within(shown).getByText('Not a right to hunt')).toBeTruthy();
    const rows = within(shown).getAllByTestId('legend-stop', { includeHiddenElements: true });
    expect(rows).toHaveLength(legend.stops.length);
    for (const [i, stop] of legend.stops.entries()) {
      // Its words beside its swatch: colour is never the only cue.
      const words = within(rows[i]!).getByText(stop.label);
      const swatch = within(rows[i]!).getByTestId('legend-swatch', { includeHiddenElements: true });
      expect(flat(swatch)).toMatchObject({
        backgroundColor: stop.color,
        width: mapChrome.legend.swatch,
        height: mapChrome.legend.swatch,
      });
      // 13 px, on the map halo.
      expect(flat(words)).toMatchObject({ fontSize: 13, textShadowRadius: sizes.mapHaloWidth });
    }
    // Past its height the stops scroll, so the chip stays small.
    const list = shown.queryAll((n) => flat(n).maxHeight === mapChrome.legend.listHeight);
    expect(list.length).toBeGreaterThan(0);
    // Its X is a full tap target.
    const hide = within(shown).getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) });
    expect(flat(hide)).toMatchObject({ width: sizes.minTapTarget, height: sizes.minTapTarget });
    await fireEvent.press(toggle(true));
    expect(
      within(chip()!).queryAllByTestId('legend-stop', { includeHiddenElements: true }),
    ).toEqual([]);
  });

  it('opens on the layers asked for (a screenshot shot), its legend folded', async () => {
    await showMap({ layers: switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true) });
    const style = map().props.mapStyle as { layers: { id: string }[] };
    expect(style.layers.map((l) => l.id)).toContain(PUBLIC_LAND_LAYERS.fill);
    expect(toggle(false)).toBeTruthy();
  });
});

describe('public land and its legend', () => {
  it('keeps the map within its budget with the folded chip; open, it is reported', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    const folded = coverage();
    measured['public land on, legend folded'] = formatCoverage(folded.fraction);
    expect(folded.withinBudget).toBe(true);
    await fireEvent.press(toggle(false));
    const open = coverage();
    measured['public land on, legend open (not budgeted)'] = formatCoverage(open.fraction);
    expect(open.fraction).toBeGreaterThan(folded.fraction);
  });

  it('hides the legend with its X; Legend in the row puts it back open and shows the map', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(toggle(false));
    await fireEvent.press(
      screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    );
    expect(chip()).toBeNull();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: LEGEND_WORDS.show }));
    expect(chip()).toBeTruthy();
    expect(toggle(true)).toBeTruthy();
    expect(screen.queryByText('Map layers')).toBeNull();
    // Hidden, then the layer turned off and on again: the legend shows again, folded.
    await fireEvent.press(
      screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    );
    await openLayers();
    await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(screen.queryByRole('button', { name: LEGEND_WORDS.show })).toBeNull();
    expect(chip()).toBeNull();
    await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(toggle(false)).toBeTruthy();
  });

  it('fades the legend with the footer while the hunter moves the map', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent(map(), 'regionWillChange', region());
    expect(flat(byId('map-chrome-legend')).opacity).toBe(0);
    expect(flat(byId('map-chrome-footer')).opacity).toBe(0);
  });
});

describe('Fit property', () => {
  it('frames the property in the open map: under the pill, above the sheet and its footer line', async () => {
    await showMap();
    await fireEvent.press(await screen.findByRole('button', { name: CONTROL_LABELS.fitProperty }));
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const [, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    const pillBottom = PILL_BOTTOM;
    expect(options.padding.top).toBeGreaterThan(pillBottom);
    // The sheet at its peek, and the footer line's row above it.
    expect(options.padding.bottom).toBe(sheetPeek('app') + FOOTER_ROW);
    expect(options.padding.right).toBeGreaterThanOrEqual(spacing.xl);
  });
});

describe('the sheet', () => {
  it('peeks with the status, Check In and Ask for a Hand, and moves between detents', async () => {
    await showMap();
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Peek',
    });
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
    expect(askForHand()).toBeTruthy();
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Half open',
    });
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
  });

  it('never offers a stand someone is in as the nearest stand', async () => {
    const radio = clubRadio();
    const heard = heardOccupancy();
    radio.club = { ...radio.club!, ...heard };
    await showMap({ radio });
    await swipe('increment');
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
    const [sam] = [...HUNTER_NAMES.keys()] as [number];
    await act(() => heard.hear([{ node: sam, standId: 1 }]));
    expect(screen.queryByRole('button', { name: /^Nearest stand/ })).toBeNull();
    await act(() => heard.hear([]));
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
  });

  it('checked in: the status, Ask for a Hand and Check Out', async () => {
    await showMap({ checkedIn: true });
    expect(screen.getByText('At Ridge Stand')).toBeTruthy();
    expect(screen.getByText(/^Since .* · 40 min ago$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeTruthy();
    expect(askForHand()).toBeTruthy();
  });
});

describe('the sheet', () => {
  // UAT 2026-12-11 (runs 209-215): checked in at a stand, the status took two lines, the peek
  // grew past the spec's and its top cut through the scale bar and the credit. The footer line
  // and the open map are laid out from the heights the sheet draws (sheetDetentHeights with the
  // measured peek), in every theme.
  it.each(['dark', 'red', 'light'] as const)(
    'keeps the footer line above a checked-in peek that grew, in the %s theme',
    async (theme) => {
      await showMap({ checkedIn: true, theme });
      const grown = sheetPeek('app') + 2 * mapChrome.footer.height;
      // The peek is a pan responder that declines touches, so the test renderer will not fire
      // its layout: its handler is called as the native layout would.
      const peek = screen.getByTestId('map-sheet-peek');
      await act(() =>
        peek.props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: SCENE.width, height: grown } },
        }),
      );
      // The sheet's top edge at the measured peek (DetentSheet draws it from the same heights),
      // up from the tab bar's top (sheetRect's bottom).
      const sheetTop = SCENE.height - grown;
      const footer = footerRect();
      // Wholly above the sheet's top edge, as when not checked in.
      expect(footer.y + footer.height).toBeLessThanOrEqual(sheetTop);
      // The same rule Fit property keeps (openMapInsets: the peek, then the footer line's row).
      await fireEvent.press(
        await screen.findByRole('button', { name: CONTROL_LABELS.fitProperty }),
      );
      const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
      const [, options] = fakeCamera.fitBounds.mock.calls.at(-1);
      expect(options.padding.bottom).toBe(grown + FOOTER_ROW);
    },
  );
});

describe('auto-hide', () => {
  const opacity = (id: string) => flat(byId(id)).opacity;

  it('fades the pill, stack and footer while the hunter moves the map, never the sheet', async () => {
    await showMap();
    jest.useFakeTimers();
    await fireEvent(map(), 'regionWillChange', region());
    for (const id of ['map-chrome-pill', 'map-chrome-stack', 'map-chrome-footer']) {
      expect(opacity(id)).toBe(0);
    }
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
    await fireEvent(map(), 'regionDidChange', region());
    await act(() => jest.advanceTimersByTime(mapChrome.autoHide.idleMs - 1));
    expect(opacity('map-chrome-pill')).toBe(0);
    await act(() => jest.advanceTimersByTime(1));
    expect(opacity('map-chrome-pill')).toBe(1);
    // A tap brings it back at once.
    await fireEvent(map(), 'regionWillChange', region());
    expect(opacity('map-chrome-stack')).toBe(0);
    await fireEvent.press(map());
    expect(opacity('map-chrome-stack')).toBe(1);
  });

  it('does not hide for a camera move the hunter did not make (Find me)', async () => {
    await showMap();
    await fireEvent(map(), 'regionWillChange', region({ userInteraction: false }));
    expect(opacity('map-chrome-pill')).toBe(1);
  });

  it('stays pinned while the mesh is quiet', async () => {
    await showMap({ mesh: heard(15) });
    await fireEvent(map(), 'regionWillChange', region());
    expect(opacity('map-chrome-pill')).toBe(1);
  });
});

const labelled = () => screen.queryAllByText(/Ridge Stand|Big Oak Ladder/);

describe('stand labels', () => {
  it('are icons only below the zoom threshold, and a tap shows the name', async () => {
    await showMap({ stands: [openStandFixture] });
    expect(labelled()).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ }));
    expect(screen.queryByText(STAND_PICKER.title)).toBeNull();
    expect(screen.getAllByText('Ridge Stand')).toHaveLength(1);
  });

  it('ask which stand where their 48 px targets overlap, a 48 px row each (standGroups)', async () => {
    // A few metres apart: at the map's opening zoom one target covers the other.
    await showMap({ stands: STANDS });
    await fireEvent.press(screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ }));
    expect(screen.queryByTestId('stand-label')).toBeNull();
    expect(screen.getByText(STAND_PICKER.title)).toBeTruthy();
    const rows = screen.getAllByTestId('stand-picker-row');
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      expect.stringMatching(/^Ridge Stand,/),
      expect.stringMatching(/^Big Oak Ladder,/),
    ]);
    for (const row of rows) expect(flat(row).minHeight).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(rows[1]!);
    expect(screen.queryByText(STAND_PICKER.title)).toBeNull();
    expect(screen.getByTestId('stand-label')).toHaveTextContent(/^(Big Oak Ladder)+$/);
  });

  it('show from the label zoom, one line within the 140 px cap, dropping one that would overlap', async () => {
    await showMap({ stands: STANDS });
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    // The two stands are about 15 px apart at zoom 16: only one name fits.
    expect(labelled()).toHaveLength(1);
    const text = labelled()[0]!;
    // One line as drawn (mapLabelText cuts the words to fit), never clipped at large text.
    expect(text.props.numberOfLines).toBeUndefined();
    expect(flat(byId('stand-label')).maxWidth).toBe(mapChrome.labels.maxWidth);
    expect(screen.queryByText('Available')).toBeNull();
    // Zoomed in with both on screen, each name fits beside its stand.
    await fireEvent(map(), 'regionDidChange', region({ zoom: 19, center: [-77.84985, 40.8] }));
    expect(labelled()).toHaveLength(2);
  });
});

describe('stand labels', () => {
  it('hide just below the label zoom and show at it', async () => {
    await showMap({ stands: [openStandFixture] });
    const at = (zoom: number) =>
      fireEvent(map(), 'regionDidChange', region({ zoom, center: [-77.8501, 40.8] }));
    await at(mapChrome.labels.minZoom - 0.01);
    expect(labelled()).toHaveLength(0);
    expect(screen.queryByTestId('stand-label')).toBeNull();
    await at(mapChrome.labels.minZoom);
    expect(labelled()).toHaveLength(1);
    await at(mapChrome.labels.minZoom - 1);
    expect(labelled()).toHaveLength(0);
  });

  it("draw no box: 13 px semibold text on the map style's 3 px halo, beside a 28 px marker, in a 48 px target", async () => {
    await showMap({ stands: [openStandFixture] });
    await fireEvent(map(), 'regionDidChange', region({ zoom: 16, center: [-77.8501, 40.8] }));
    const { text, marker, halo } = { ...mapChrome.labels, halo: mapChrome.labels.text.halo };
    const name = flat(screen.getByText('Ridge Stand'));
    expect([name.fontSize, name.color]).toEqual([text.size, stylePictures.hybrid.text]);
    expect(name.fontFamily).toBe(UI_FONT_FACES[text.weight]);
    expect(name.fontSize).toBeGreaterThanOrEqual(13);
    // The halo: the name again in the plate colour, filling the 3 px around it (two rings of
    // copies, at half the halo and at the halo), hidden from screen readers.
    const copies = byId('stand-label').queryAll(
      (n) => n.type === 'Text' && flat(n).color === stylePictures.hybrid.halo,
    );
    const radii = copies.map((copy) => Math.hypot(num(flat(copy).left), num(flat(copy).top)));
    expect(copies).toHaveLength(HALO_STEPS.length);
    for (const r of radii) expect(r).toBeLessThanOrEqual(halo + 0.01);
    expect(Math.max(...radii)).toBeCloseTo(halo, 1);
    expect(Math.min(...radii)).toBeCloseTo(halo / 2, 1);
    // No plate behind it.
    expect(flat(byId('stand-label')).backgroundColor).toBeUndefined();
    expect(flat(byId('stand-square')).width).toBe(marker);
    const target = screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ });
    expect(flat(target).minHeight).toBe(sizes.minTapTarget);
  });
});

describe('the sheet at full', () => {
  const chromeIds = ['map-chrome-pill', 'map-chrome-stack', 'map-chrome-footer'];

  it('hides the pill, stack and footer, and its header names the club with a collapse to half', async () => {
    await showMap();
    await swipe('increment');
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
    for (const id of chromeIds) {
      const piece = byId(id);
      expect(flat(piece).opacity).toBe(0);
      expect(piece.props.pointerEvents).toBe('none');
      expect(piece.props.accessibilityElementsHidden).toBe(true);
    }
    // Hidden from screen readers: the only club name read out is the sheet's header.
    expect(screen.queryByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeNull();
    expect(within(byId('map-chrome-sheet')).getByText('Pine Ridge Hunt Club')).toBeTruthy();
    // Ask for a Hand stays one tap away at every detent.
    expect(askForHand()).toBeTruthy();
    // A ghost icon button, its hit area padded to 48 (hitSlop).
    const collapse = screen.getByRole('button', { name: SHEET_TOGGLE.less });
    expect(num(flat(collapse).width) + slopOf(collapse).across).toBeGreaterThanOrEqual(
      sizes.minTapTarget,
    );
    expect(hitHeight(collapse)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(collapse);
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Half open',
    });
    for (const id of chromeIds) expect(flat(byId(id)).opacity).toBe(1);
    expect(screen.queryByRole('button', { name: SHEET_TOGGLE.less })).toBeNull();
    expect(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeTruthy();
  });
});

const side = (label: string) => `on its side, ${label} (map ${MAP.width} x ${MAP.height})`;

/** The hooks every 'on its side (a short window): the sheet is a side sheet' group runs. */
function sideSheetHooks() {
  beforeAll(() => hold(ON_ITS_SIDE));
  afterAll(() => hold(UPRIGHT));
}

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('keeps the budget at rest, the sheet docked bottom left beside the notch', async () => {
    await showMap();
    const sheet = sheetRect();
    expect(sheet.x).toBe(ON_ITS_SIDE.insets.left);
    expect(sheet.width).toBe(mapChrome.sheet.side.width);
    // The footer line sits beside it on the map's bottom, never under it.
    expect(footerRect().x).toBeGreaterThanOrEqual(sheet.x + sheet.width);
    const report = coverage();
    measured[side('at rest')] = formatCoverage(report.fraction);
    expect(report.budget).toBe(mapChrome.budget.phone);
    expect(report.withinBudget).toBe(true);
    // Check In and Ask for a Hand stay in the peek, each 48 px or more.
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
  });

  it('keeps the budget checked in', async () => {
    await showMap({ checkedIn: true });
    const report = coverage();
    measured[side('checked in')] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('has the short tab bar (48 px over the inset), so the map keeps its height', () => {
    const { bottom } = ON_ITS_SIDE.insets;
    expect(SCREEN.height - SCENE.height).toBe(MOBILE_TAB_BAR_HEIGHT.short + bottom);
    expect(SCENE.height).toBeGreaterThan(
      SCREEN.height - tabBarHeight({ fontScale: 1, bottomInset: bottom }),
    );
  });

  it('measures what the shoot measures: the pill and footer boxes hug what they show', async () => {
    await showMap();
    const pill = flat(byId('map-chrome-pill'));
    expect(pill.width).toBeUndefined();
    expect(num(pill.maxWidth)).toBeGreaterThan(mapChrome.pill.maxWidth);
    expect(pillRect().width).toBeLessThanOrEqual(mapChrome.pill.maxWidth);
    expect(flat(byId('map-chrome-footer')).right).toBeUndefined();
    // The card, open, takes the room to the stack's left again.
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(flat(byId('map-chrome-pill')).width).toBe(pill.maxWidth);
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('peeks with the status over Check In and Ask for a Hand: under a tenth of the map', async () => {
    await showMap();
    const sheet = sheetRect();
    expect(sheet.height).toBe(sheetPeek('app', true));
    expect(screen.getByText(/Nobody can see you yet/)).toBeTruthy();
    // Check In's word has its row's width (the 851 by 393 room for it is tested with the sheet).
    expect(
      within(screen.getByRole('button', { name: 'Check In' })).getByText('Check In'),
    ).toBeTruthy();
    // Ask for a Hand: at least a 48 square, its gold hand over its word, its name spoken in full.
    const ask = askForHand();
    expect(flat(ask).minHeight).toBe(mapChrome.sheet.actionRow);
    expect(flat(ask).minWidth).toBe(mapChrome.sheet.actionRow);
    expect(within(ask).getByText(ASK_FOR_A_HAND_SHORT)).toBeTruthy();
    expect(ASK_FOR_A_HAND.startsWith(ASK_FOR_A_HAND_SHORT)).toBe(true);
    expect((sheet.width * sheet.height) / (MAP.width * MAP.height)).toBeLessThan(0.15);
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it("gives way to the sheet: no stand's or hunter's name on it, names above it", async () => {
    const view = { center: { lon: -77.86, lat: 40.8 }, zoom: 16, bearing: 0 };
    const at = (x: number, y: number) => groundPoint({ x, y }, view, SCENE);
    // On the sheet's peek, bottom left; and in the open map above it.
    const onSheet = at(ON_ITS_SIDE.insets.left + 150, SCENE.height - 40);
    const above = at(ON_ITS_SIDE.insets.left + 150, 120);
    await showMap({
      stands: [
        { ...openStandFixture, id: 'under', name: 'Creek Stand', position: onSheet },
        { ...openStandFixture, id: 'above', name: 'Ridge Stand', position: above },
      ],
      hunters: [hunterFixture(0, { position: onSheet, place: { kind: 'stand', name: 'Creek' } })],
    });
    await fireEvent(map(), 'regionDidChange', region({ zoom: view.zoom }));
    expect(screen.queryByText('Creek Stand')).toBeNull();
    expect(screen.getByText('Ridge Stand')).toBeTruthy();
    // The hunter on the sheet keeps the ring, not the label.
    expect(
      within(byId('map')).getAllByTestId('freshness-ring', { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(screen.queryByTestId('hunter-label', { includeHiddenElements: true })).toBeNull();
    // Moved off the sheet (the map centred on them), the same hunter's label shows.
    await fireEvent(
      map(),
      'regionDidChange',
      region({ zoom: view.zoom, center: [onSheet.lon, onSheet.lat] }),
    );
    expect(within(screen.getByTestId('hunter-label')).getByText('Dale')).toBeTruthy();
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('opens on the property, fitted to the open map beside the sheet', async () => {
    mockLocation.position = null;
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    fakeCamera.fitBounds.mockClear();
    await showMap({ ground: GROUND, initialView: null });
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(polygonBounds(HOME_LINE));
    expect(options.duration).toBe(0);
    // Beside the side sheet (in the safe area), not under it; the map's whole height.
    expect(options.padding.left).toBe(
      ON_ITS_SIDE.insets.left + mapChrome.sheet.side.width + spacing.xl,
    );
    // The property clears the footer line.
    expect(options.padding.bottom).toBeGreaterThanOrEqual(FOOTER_ROW);
    // Moving the sheet never refits it.
    const calls = fakeCamera.fitBounds.mock.calls.length;
    await swipe('increment');
    expect(fakeCamera.fitBounds.mock.calls.length).toBe(calls);
  });

  it('at full stands beside the map: the chrome stays and the pill moves beside it', async () => {
    await showMap();
    await swipe('increment');
    await swipe('increment');
    const sheet = sheetRect();
    expect(sheet.y).toBe(MAP.y);
    expect(sheet.height).toBe(MAP.height);
    expect(flat(byId('map-chrome-stack')).opacity ?? 1).not.toBe(0);
    expect(pillRect().x).toBeGreaterThanOrEqual(sheet.x + sheet.width);
    expect(screen.getByRole('button', { name: CONTROL_LABELS.layers })).toBeTruthy();
  });
});

/**
 * The club map editor (club admins; "Map chrome" 7) keeps the same budget: its pill (Done and
 * Cancel while editing) and the same sheet, at its peek in every mode. It is a screen of its
 * own, so its map runs from the status bar to the bottom of the screen (no tab bar), and its
 * sheet sits above the home indicator.
 */
async function showEditor() {
  const cloud = fakeClubApi({ featuresUntil: '2099-01-01T00:00:00.000Z', admin: true });
  const { db, wrap } = await clubWrapper({
    session: fakeSession(true),
    api: cloud,
    secrets: memorySecureStorage(),
  });
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), me, NOW);
  await syncClub(db, cloud, CLUB_ID, NOW);
  await render(await inTheme(wrap(<ClubMapEditor clubId={CLUB_ID} onClose={jest.fn()} />), 'dark'));
  await screen.findByLabelText(EDIT_MENU.open.name);
  await fireEvent(screen.getByTestId('club-map-editor'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...SCREEN } },
  });
  await act(async () => undefined);
}

/** The editor's pill (inset from both edges, one tap target tall), its icon group and its sheet. */
function editorCoverage(): CoverageReport {
  const pill = flat(byId('edit-pill'));
  const pillRect = {
    x: num(pill.left),
    y: num(pill.top),
    width: SCREEN.width - num(pill.left) - num(pill.right),
    height: num(pill.minHeight),
  };
  const editorMap = {
    x: 0,
    y: mockInsets.top,
    ...SCREEN,
    height: SCREEN.height - mockInsets.top,
  };
  const sheet = sheetRect('edit-sheet', SCREEN.height - mockInsets.bottom);
  // At rest its icon group too: Layers, Find me / Reset and Search for a place.
  const stack = screen.queryByTestId('map-chrome-stack') ? [stackRect()] : [];
  return measureCoverage(editorMap, [pillRect, sheet, ...stack], SCREEN.width);
}

const modes: [string, () => Promise<void>][] = [
  ['at rest', async () => undefined],
  ['drawing a property', () => fromMenu(editCopy.addProperty)],
  ['placing a stand', () => fromMenu(editCopy.addStand)],
  ['drawing a zone', () => fromMenu(editCopy.addZone)],
];

/** Opens the Add menu (raising the sheet), then one of its rows: the editor opens at peek. */
async function fromMenu(item: string) {
  await fireEvent.press(screen.getByLabelText(EDIT_MENU.open.name));
  await fireEvent.press(screen.getByText(item));
}

/** The hooks every 'the club map editor' group runs. */
function clubMapEditorHooks() {
  afterAll(() => hold(UPRIGHT));
}

describe('the club map editor', () => {
  clubMapEditorHooks();

  describe.each([
    ['upright', UPRIGHT],
    ['on its side', ON_ITS_SIDE],
  ] as const)('%s', (way, phone) => {
    beforeAll(() => hold(phone));

    it.each(modes)('keeps the budget %s, the sheet at its peek', async (mode, open) => {
      await showEditor();
      await open();
      expect(byId('map-sheet-handle').props.accessibilityValue).toEqual({ text: 'Peek' });
      if (way === 'on its side') {
        expect(sheetRect('edit-sheet').width).toBe(mapChrome.sheet.side.width);
      }
      // The icon group shows at rest only (editing hides it, as on the web).
      expect(!!screen.queryByTestId('map-chrome-stack')).toBe(mode === 'at rest');
      const report = editorCoverage();
      measured[`club map editor, ${way}, ${mode}`] = formatCoverage(report.fraction);
      expect(report.budget).toBe(mapChrome.budget.phone);
      expect(report.withinBudget).toBe(true);
    });
  });
});

describe('shapes from a direct chat', () => {
  const route = DALE_ROUTE_ITEM;
  const dale = route.conversation;
  beforeAll(() => chatStore.add(route));
  afterEach(() => act(() => shapeOverlay.hide()));

  it('are not on the map until Show on map', async () => {
    await showMap();
    expect(screen.queryByTestId('source:chat-shapes', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('shape-overlay')).toBeNull();
  });

  it('show in the shared pink, say whose chat they are from, fit the map, and Hide', async () => {
    await showMap();
    fakeCamera.fitBounds.mockClear();
    await act(() => shapeOverlay.show({ conversation: dale, name: 'Dale', focus: route.id }));

    const line = byId('layer:chat-shapes-line');
    expect(line.props.paint).toEqual(
      expect.objectContaining({ 'line-color': sharedMark.color, 'line-width': sharedMark.width }),
    );
    expect(byId('layer:chat-shapes-halo').props.paint['line-color']).toBe(sharedMark.halo.color);
    // Never one of the club's own layers.
    expect(line.props.paint['line-color']).not.toBe(zoneOutline.color);
    expect(screen.getByText('Drag out this way')).toBeTruthy();

    const [bounds] = fakeCamera.fitBounds.mock.calls.at(-1)!;
    expect(bounds).toEqual(boundsAround(CREEK_ROUTE.points));

    const banner = screen.getByTestId('shape-overlay');
    expect(within(banner).getByText('From chat with Dale')).toBeTruthy();
    // The plate is map chrome: held to the budget with the rest.
    const report = coverage();
    measured['shapes from a chat, From chat with Dale'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
    const hide = within(banner).getByRole('button', { name: 'Hide shapes from chat with Dale' });
    expect(hitHeight(hide)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(hide);
    expect(screen.queryByTestId('shape-overlay')).toBeNull();
    expect(screen.queryByTestId('source:chat-shapes', { includeHiddenElements: true })).toBeNull();
  });
});

const compass = () => screen.getByRole('button', { name: COMPASS_WORDS.label });
const dialTurn = () =>
  (
    flat(screen.getByTestId('map-compass-dial', { includeHiddenElements: true })).transform as {
      rotate: string;
    }[]
  )[0]!.rotate;

describe('the compass', () => {
  it('shows north up too, under the icon group, and says which way the map faces', async () => {
    await showMap();
    expect(compass().props.accessibilityHint).toBe(COMPASS_WORDS.hint);
    expect(compass().props.accessibilityValue).toEqual({ text: 'Facing north' });
    expect(dialTurn()).toBe('0deg');
    // Clear of the group: its top is under the group's bottom edge.
    const group = stackRect();
    expect(compassRect().y).toBeGreaterThan(group.y + group.height);
    // Centred under the group (its square dial is narrower than the named cells).
    expect(compassRect().x).toBe(group.x + COMPASS_INSET);
  });

  it('turns its N against the map, and says the bearing', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 40 }));
    expect(dialTurn()).toBe('-40deg');
    expect(compass().props.accessibilityValue).toEqual({ text: 'Facing northeast, 40 degrees' });
  });

  it('follows the fingers while the map is still turning', async () => {
    await showMap();
    await fireEvent(map(), 'regionIsChanging', region({ bearing: 90 }));
    expect(dialTurn()).toBe('-90deg');
  });

  it('turns the map north up and flat where it is on a tap', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 200, center: [-77.85, 40.81] }));
    fakeCamera.easeTo.mockClear();
    await fireEvent.press(compass());
    expect(fakeCamera.easeTo).toHaveBeenCalledWith({
      center: [-77.85, 40.81],
      bearing: 0,
      pitch: 0,
    });
  });

  it('stays while the map moves (the group fades), and hides under a full sheet', async () => {
    await showMap();
    await fireEvent(map(), 'regionWillChange', region());
    expect(num(flat(byId('map-chrome-stack')).opacity)).toBe(0);
    expect(flat(byId('map-chrome-compass')).opacity).toBe(1);
    expect(compass()).toBeTruthy();
  });
});

describe('the compass', () => {
  it('is one more cell of the icon group: its surface, a 48 px target', async () => {
    await showMap();
    const cell = compass();
    expect(hitHeight(cell)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(flat(cell)).toMatchObject({
      ...groupSurface(uiThemes.dark),
      width: COMPASS_WIDTH,
      height: COMPASS_HEIGHT,
    });
  });

  it('draws a two-toned needle under an Archivo N, from theme tokens', async () => {
    await showMap();
    // react-native-svg hands its native paths a processed colour.
    const mark = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).props;
    const drawn = (color: string) => ({ type: 0, payload: processColor(color) });
    const { colors } = uiThemes.dark;
    // North filled in the north arrow's red; south a muted outline, so it differs by shape too.
    expect(mark('map-compass-north').fill).toEqual(drawn(colors.alert));
    expect(mark('map-compass-south')).toMatchObject({
      stroke: drawn(colors['muted-foreground']),
      strokeWidth: mapChrome.compass.needle.outline,
    });
    expect(mark('map-compass-south').fill).not.toEqual(drawn(colors['muted-foreground']));
    const letter = screen.getByTestId('map-compass-letter', { includeHiddenElements: true });
    expect(letter.props.children).toBe(COMPASS_WORDS.north);
    expect(flat(letter)).toMatchObject({
      fontFamily: UI_FONT_FACES[uiThemes.dark.text.mapLabel.weight],
      fontSize: uiThemes.dark.text.mapLabel.size,
      color: colors.foreground,
    });
    expect(num(flat(letter).fontSize)).toBeGreaterThanOrEqual(UI_MIN_TEXT);
  });
});

const reset = () => screen.getByRole('button', { name: CONTROL_LABELS.reset });
const clearCamera = () => {
  fakeCamera.flyTo.mockClear();
  fakeCamera.fitBounds.mockClear();
  fakeCamera.easeTo.mockClear();
};
/** A free party's radio: no club, so no ground of its own. */
const partyRadio = (): CheckInRadio => ({ ...clubRadio(), audience: 'party', club: undefined });

describe('Reset the map', () => {
  it('is Find me, says what it does, shows its name, and is a 48 px target', async () => {
    await showMap();
    expect(reset().props.accessibilityHint).toBe(RESET_HINT);
    expect(hitHeight(reset())).toBeGreaterThanOrEqual(sizes.minTapTarget);
    // One Find me (the reset), its name drawn under its crosshair.
    expect(screen.getAllByRole('button', { name: /^Find me$/ })).toHaveLength(1);
    expect(
      within(reset()).getByText(CONTROL_SHORT_LABELS.reset, { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('centres on you, north up and flat, with a fix', async () => {
    await showMap({ ground: GROUND });
    clearCamera();
    await fireEvent.press(reset());
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
    expect(mockLocation.locate).not.toHaveBeenCalled();
  });

  it("frames the club's ground with no fix, then moves to you when one comes in", async () => {
    mockLocation.position = null;
    const found = { lat: 40.799, lon: -77.861 };
    mockLocation.locate.mockResolvedValue(found);
    await showMap({ ground: GROUND });
    clearCamera();
    await fireEvent.press(reset());
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(polygonBounds(HOME_LINE));
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    expect(mockLocation.locate).toHaveBeenCalled();
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [found.lon, found.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
  });

  it('offers no Fit property with no club ground (a free party)', async () => {
    await showMap({ radio: partyRadio() });
    expect(screen.queryByRole('button', { name: CONTROL_LABELS.fitProperty })).toBeNull();
  });
});

describe('Reset the map', () => {
  it('frames the map saved last with no fix and no ground (a free party)', async () => {
    mockLocation.position = null;
    mockSaved.packs = [SAVED];
    await showMap({ radio: partyRadio() });
    clearCamera();
    await fireEvent.press(reset());
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(SAVED.bounds);
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('turns north up and flat where it is with nothing to centre on', async () => {
    mockLocation.position = null;
    await showMap({ radio: partyRadio() });
    await fireEvent(map(), 'regionDidChange', region({ bearing: 120, center: [-77.85, 40.81] }));
    clearCamera();
    await fireEvent.press(reset());
    expect(fakeCamera.easeTo).toHaveBeenCalledWith({
      center: [-77.85, 40.81],
      ...MAP_RESET_CAMERA,
    });
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
  });
});

/** Forgets the camera's moves and the view it first rendered with. */
const clearOpening = () => {
  fakeCamera.flyTo.mockClear();
  fakeCamera.fitBounds.mockClear();
  fakeCamera.rendered.mockClear();
};
/** The view the map's camera first rendered with. */
const opened = () =>
  fakeCamera.rendered.mock.calls[0]![0].initialViewState as {
    bounds?: unknown;
    center?: unknown;
    zoom?: unknown;
  };

describe('where the map opens (no view asked for)', () => {
  beforeEach(clearOpening);

  it('on you with a fix, over the club ground and saved areas, without asking', async () => {
    mockSaved.packs = [SAVED];
    await showMap({ ground: GROUND, initialView: null });
    expect(opened()).toEqual({ center: [YOUR_FIX.lon, YOUR_FIX.lat], zoom: CENTER_ON_ME_ZOOM });
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
    expect(mockLocation.locate).not.toHaveBeenCalled();
  });

  it("on the club's ground with no fix", async () => {
    mockLocation.position = null;
    mockSaved.packs = [SAVED];
    await showMap({ ground: GROUND, initialView: null });
    expect(opened().bounds).toEqual(polygonBounds(HOME_LINE));
    expect(fakeCamera.fitBounds.mock.calls.at(-1)[0]).toEqual(polygonBounds(HOME_LINE));
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('on the zone saved last for a free party with no fix (never the whole US)', async () => {
    mockLocation.position = null;
    mockSaved.packs = [SAVED];
    await showMap({ radio: partyRadio(), initialView: null });
    expect(opened().bounds).toEqual(SAVED.bounds);
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(SAVED.bounds);
    expect(options).toMatchObject({ duration: 0, ...MAP_RESET_CAMERA });
  });
});

describe('where the map opens (no view asked for)', () => {
  beforeEach(clearOpening);

  it("on the phone's region with nothing known (never the whole US), and flies to the first fix", async () => {
    mockLocation.position = null;
    await showMap({ radio: partyRadio(), initialView: null });
    expect(opened()).toEqual(REGION_START);
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
    // Location already allowed: the fix comes in with no tap.
    mockLocation.position = YOUR_FIX;
    await fireEvent(map(), 'regionDidChange', region({ userInteraction: false }));
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
  });

  it('stays where the hunter moved it when a fix comes in later', async () => {
    mockLocation.position = null;
    await showMap({ radio: partyRadio(), initialView: null });
    await fireEvent(map(), 'regionWillChange', region());
    mockLocation.position = YOUR_FIX;
    await fireEvent(map(), 'regionDidChange', region());
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });
});

describe("the sheet's Out now and Change mode", () => {
  it('a tap on an Out now hunter flies the map to them', async () => {
    await showMap();
    await swipe('increment');
    fakeCamera.flyTo.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: /^Dale, Creek Stand/ }));
    const dale = hunterFixture(0).position;
    expect(fakeCamera.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [dale.lon, dale.lat] }),
    );
  });

  it('says Change mode, as Check In does, and opens Check In', async () => {
    await showMap({ checkedIn: true });
    await swipe('increment');
    expect(screen.queryByText('Change spot')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: CHANGE_MODE }));
    expect(router.navigate).toHaveBeenCalledWith(CHECK_IN_ROUTE);
  });
});

describe('Not saved for no-signal use', () => {
  const hint = () => screen.queryByRole('button', { name: `${NOT_SAVED}. ${DOWNLOAD_THIS_AREA}` });

  it('shows over the footer line where nothing saved covers the map, and opens Download this area', async () => {
    await showMap();
    expect(hint()).toBeTruthy();
    expect(hitHeight(hint()!)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    const report = coverage();
    measured['zone not saved, its line shown'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
    // The line's own words, then the sheet's title once it opens.
    expect(screen.getAllByText(DOWNLOAD_THIS_AREA)).toHaveLength(1);
    await fireEvent.press(hint()!);
    expect(await screen.findAllByText(DOWNLOAD_THIS_AREA)).toHaveLength(2);
  });

  it('hides where a saved area covers the map, or zoomed out past one zone', async () => {
    mockSaved.packs = [SAVED];
    await showMap();
    expect(hint()).toBeNull();
    mockSaved.packs = [{ ...SAVED, status: 'downloading', downloadedAt: null }];
    await fireEvent(map(), 'regionDidChange', region({ center: [-77.86, 40.8] }));
    expect(hint()).toBeTruthy();
    await fireEvent(map(), 'regionDidChange', region({ zoom: 9 }));
    expect(hint()).toBeNull();
  });
});

describe("the pill card's mesh row", () => {
  it('with no radio, offers Pair your radio, which opens pairing', async () => {
    await showMap({ mesh: { radioConnected: false, radioCount: 0, lastHeardAt: null } });
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(screen.getByText('No radio connected')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.title }));
    expect(router.push).toHaveBeenCalledWith(PAIR_RADIO_ROUTE);
  });

  it('with a radio, has no Pair your radio', async () => {
    await showMap();
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(screen.queryByRole('button', { name: radioCopy.pair.title })).toBeNull();
  });
});

// UI Director's ruling (2026-12-11): on the night styles every surface floating over the map takes
// the style's theme, not the app's: Red light's reds and Night Scout's dark in both app themes (a
// white slab on a red-light map ruins night vision). Hybrid, Topo and Aerial keep the app's.
/** The floating pieces: the pill, the icon stack, the compass, the sheet and the legend. */
const SURFACES = [
  'map-chrome-pill',
  'map-chrome-stack',
  'map-chrome-compass',
  'map-chrome-sheet',
  'map-chrome-legend',
];

describe('the surfaces over the map on the night styles', () => {
  describe.each(['light', 'dark'] as const)('in the %s app theme', (appTheme) => {
    it.each(['nightScout', 'redLight'] as const)(
      'draws the pill, stack, compass, sheet, legend and Layers on %s in its theme, at WCAG AA',
      async (id) => {
        const layers = switchOverlay(chooseMapStyle(DEFAULT_LAYER_CHOICES, id), 'publicLand', true);
        const style = mapStyleIdOf(layers, appTheme);
        const expected = surfaceTheme(style, appTheme);
        expect(expected).toBe(id === 'redLight' ? 'red' : 'dark');
        await showMap({ layers, theme: appTheme, ground: GROUND });
        // Only the surfaces' theme and the map's own picture (the legend's swatches and words).
        const allowed = mapPictureColors(expected);
        for (const testID of SURFACES)
          expect(offThemeColors(byId(testID), expected, allowed)).toEqual([]);
        // Layers and its thumbnails too: red light's pictures on its own surfaces.
        await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
        const sheet = (await screen.findByText('Map layers')).parent!.parent!;
        expect(offThemeColors(sheet, expected, allowed)).toEqual([]);
        if (expected === 'red')
          for (const basemap of BASEMAP_LAYER_IDS)
            expect(
              screen.getAllByTestId(`basemap-thumb-${basemapThumbName(basemap, 'red')}`, {
                includeHiddenElements: true,
              }).length,
            ).toBeGreaterThan(0);
        const { text, icon } = floatingContrast(themes[expected], style);
        expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
      },
    );

    it('keeps the app’s theme on the surfaces over Hybrid', async () => {
      await showMap({ theme: appTheme, ground: GROUND });
      for (const testID of SURFACES.slice(0, 4))
        expect(offThemeColors(byId(testID), appTheme, mapPictureColors(appTheme))).toEqual([]);
    });
  });
});

describe('the surfaces over the map on the night styles', () => {
  it('draws nothing near-white or blue on the Map tab on Red light in a daylight app', async () => {
    const layers = switchOverlay(
      chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight'),
      'publicLand',
      true,
    );
    const { container } = await showMap({ layers, theme: 'light', ground: GROUND });
    expect(offRedLight(colorsOnScreen(container))).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await screen.findByText('Map layers');
    expect(offRedLight(colorsOnScreen(container))).toEqual([]);
  });

  // UI Director's review of PR 370 (2026-12-11): the tab bar under the map takes the same theme.
  describe.each(['light', 'dark'] as const)('in the %s app theme', (appTheme) => {
    it.each(['hybrid', 'nightScout', 'redLight'] as const)(
      'gives the tab bar under the map on %s its surfaces’ theme',
      async (id) => {
        const layers = chooseMapStyle(DEFAULT_LAYER_CHOICES, id);
        const onTabBarTheme = jest.fn();
        const { unmount } = await showMap({ layers, theme: appTheme, onTabBarTheme });
        const expected = surfaceTheme(mapStyleIdOf(layers, appTheme), appTheme);
        expect(onTabBarTheme).toHaveBeenLastCalledWith(expected);
        if (id === 'redLight') expect(expected).toBe('red');
        // Gone with the map.
        await unmount();
        expect(onTabBarTheme).toHaveBeenLastCalledWith(null);
      },
    );
  });
});
