// The whole app as the dev-only screenshot mode runs it (src/screenshot): this hunter signed in
// as the sample club's admin, the club synced to the phone, the stand-in radio, and the real root
// and tab layouts and tab screens, opened on the landing tab (Map). The screens the tabs open are
// stand-ins that name their route. On an in-memory database (no native modules, no network).
//
// The test file applies the module stand-ins in sampleAppModules.tsx (jest.mock is hoisted per
// file), with the usual fakes (fakeMapLibre, fakeBleManager, fakeNotifications, fakePhoneSettings,
// fakeQrScanner).
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import RootLayout from '../app/_layout';
import TabLayout from '../app/(tabs)/_layout';
import ChatTab from '../app/(tabs)/chat';
import MapTab from '../app/(tabs)/index';
import ClubTab from '../app/(tabs)/party';
import { CHECK_IN_ROUTE } from '../checkin/routes';
import {
  BOARD_ROUTE,
  CLUB_DETAILS_ROUTE,
  CLUB_MAP_ROUTE,
  JOIN_ROUTE,
  MEMBERS_ROUTE,
  SIGN_IN_ROUTE,
} from '../club/routes';
import * as clubStore from '../club/clubSnapshot';
import { PAIR_RADIO_ROUTE } from '../radio/routes';
import { ADVANCED_RADIO_ROUTE } from '../settings/routes';

/** The routes the tabs open, each a stand-in naming its route. */
const OPENED_ROUTES = [
  CHECK_IN_ROUTE,
  CLUB_DETAILS_ROUTE,
  CLUB_MAP_ROUTE,
  MEMBERS_ROUTE,
  JOIN_ROUTE,
  SIGN_IN_ROUTE,
  BOARD_ROUTE,
  PAIR_RADIO_ROUTE,
  ADVANCED_RADIO_ROUTE,
];

/** What a stand-in screen says: the route it stands in for. */
export const routeStandIn = (route: string) => `Screen ${route}`;

/**
 * The sample app as on a first sign-in before any club (job A02): this hunter signed in, but no
 * club saved on the phone. Before renderSampleApp; undone by jest.restoreAllMocks.
 */
export function withNoClubYet(): void {
  jest.spyOn(clubStore, 'saveClubSnapshot').mockResolvedValue(undefined);
}

/** Renders the sample app on its landing tab (Map). */
export async function renderSampleApp(): Promise<void> {
  const openedScreens = Object.fromEntries(
    OPENED_ROUTES.map((route) => [
      route.slice(1),
      function StandIn() {
        return <Text>{routeStandIn(route)}</Text>;
      },
    ]),
  );
  await renderRouter(
    {
      _layout: RootLayout,
      '(tabs)/_layout': TabLayout,
      '(tabs)/index': MapTab,
      '(tabs)/chat': ChatTab,
      '(tabs)/party': ClubTab,
      ...openedScreens,
    },
    { initialUrl: '/' },
  );
}
