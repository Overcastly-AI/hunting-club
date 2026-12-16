// The Map tab's screen as its tests (map/__tests__/mapScreen.*.test.tsx) draw it: MapScreen on the
// held phone (mapChromeRects' hold) in a paid club's providers, and the gestures they make. Each
// test file applies mapScreenModules' stand-ins and calls mapScreenHooks.
import {
  ASK_FOR_A_HAND,
  BASEMAPS,
  DEFAULT_LAYER_CHOICES,
  type LayerChoices,
} from '@huntclub/shared';
import { mapChrome, type AppThemePreference, type ThemeName } from '@huntclub/design';
import { CheckInMode } from '@huntclub/mesh';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { type ReactNode, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { ClubGroundContext, PropertySelectionContext } from '../club/ClubProvider';
import { ClubEntitlementContext } from '../club/entitlement';
import type { ClubGround } from '../club/store';
import { migrate, migrations } from '../db';
import { HELP_AUDIENCE_TEXT } from '../domain/audience';
import { baseOf } from '../map/basemaps';
import { CONTROL_LABELS } from '../map/components/MapControls';
import { createMapDataStore } from '../map/dataSource';
import { MapScreen, type MapScreenProps } from '../map/MapScreen';
import type { MapData } from '../map/types';
import { TabBarMapSurface } from '../navigation/tabBarTheme';
import { heardOccupancy } from './checkInFixtures';
import { fakeClockHooks } from './fakeClock';
import { fakeYourLocationHooks } from './fakeYourLocation';
import { layout } from './mapChromeRects';
import { NOW, YOUR_FIX, hunterFixture, openStandFixture } from './mapFixtures';
import { phoneDb, savedMaps, type SavedPack } from './mapScreenModules';
import { createTestDatabase } from './nodeSqlite';
import { inTheme } from './themeAudit';
import { warmUpHooks } from './warmUp';

/** An area downloaded yesterday of the basemap the map opens on, around the tests' map. */
export const SAVED: SavedPack = {
  bounds: [-78, 40.7, -77.7, 40.9],
  downloadedAt: NOW - 86_400_000,
  source: BASEMAPS[baseOf(DEFAULT_LAYER_CHOICES.basemap)].source,
  status: 'complete',
};

/** A fresh phone database, every migration applied, under reduce motion. */
async function freshPhone() {
  phoneDb.current = createTestDatabase();
  await migrate(phoneDb.current, migrations);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
}

/**
 * The file's Map tab and Layers sheet drawn once before its tests (warmUpHooks); each test: a
 * fresh database, your fix, nothing saved, reduce motion, and a fixed day.
 */
export function mapScreenHooks() {
  warmUpHooks(async () => {
    await freshPhone();
    const view = await showMap();
    await openLayers();
    return view;
  });
  beforeEach(freshPhone);
  fakeYourLocationHooks(YOUR_FIX);
  beforeEach(() => {
    savedMaps.packs = [];
  });
  // A fixed day, so the pill's next time and the overdue alert never hang on when CI runs.
  fakeClockHooks(NOW);
}

/** The mesh, last heard `minutesAgo`. */
export const heard = (minutesAgo: number): MapData['mesh'] => ({
  radioConnected: true,
  radioCount: 3,
  lastHeardAt: NOW - minutesAgo * 60_000,
});

/** A club member's radio: nobody checked in, or checked in at a stand. */
export function clubRadio(checkedIn = false): CheckInRadio {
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

/** A free party's radio: no club, so no ground of its own. */
export const partyRadio = (): CheckInRadio => ({
  ...clubRadio(),
  audience: 'party',
  club: undefined,
});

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

/** Draws the Map tab as `options` ask, laid out on the held phone, once the club's name shows. */
export async function showMap({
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
    nativeEvent: { layout: { x: 0, y: 0, ...layout.scene } },
  });
  // Reduce motion settles (the fades and the sheet are instant under it).
  await act(async () => undefined);
  return rendered;
}

/** The map's region event: over the opening view, moved by the hunter unless `over` says. */
export const region = (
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
export const map = () => screen.getByTestId('map');

/**
 * A screen reader's swipe up (increment) or down (decrement) on the sheet's grabber zone. Called
 * on the handler itself: the zone's pan handlers decline touches, so Testing Library would skip
 * the event, but a screen reader's action reaches it.
 */
export const swipe = (actionName: 'increment' | 'decrement') =>
  act(() =>
    screen
      .getByTestId('map-sheet-handle')
      .props.onAccessibilityAction({ nativeEvent: { actionName } }),
  );

/** Ask for a Hand: its name, with who it pings as its hint (never worded like an emergency). */
export function askForHand() {
  const ask = screen.getByRole('button', { name: ASK_FOR_A_HAND });
  expect(ask.props.accessibilityHint).toBe(HELP_AUDIENCE_TEXT.club);
  return ask;
}

/** The footer's credit as drawn: its lines joined (the shared fitCredit's, at this map's width). */
export const footerCredit = () =>
  screen
    .queryAllByTestId('map-credit', { includeHiddenElements: true })
    .map((line) => line.props.children as string)
    .join(' ');

/** Opens the Map layers sheet from the icon stack. */
export const openLayers = async () => {
  await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
  await screen.findByText('Map layers');
};
