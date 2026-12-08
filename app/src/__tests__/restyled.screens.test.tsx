/**
 * The screens restyled in the redesign (P5b: Map controls and bottom sheet, Chat, Check In;
 * P5c: onboarding states, sign-in, Join club, the Clubhouse board, Legal, the map's layer and
 * download sheets, Pair your radio; map-first M3: the top plate and readout strip, hunter and
 * stand markers, the bottom sheet's states, Check In for a club; map chrome: the top pill and its
 * card, the icon stack, the sheet with detents) at 200 % text: the shared
 * audit (48 px targets, spoken labels, nothing clipped) and the spoken labels each screen had
 * before. Then the same screens in the light theme, where every colour must come from the
 * light theme's tokens (or the basemap pictures, which are imagery and the same in both), and
 * in red light. And at the app's own Text size of 200 % on a phone left at 100 %.
 */
import {
  darkTheme,
  textScaleFor,
  type AppThemePreference,
  type TextSizePreference,
} from '@huntclub/design';
import {
  chooseBasemap,
  conditionsReadout,
  DAY_MS,
  DEFAULT_LAYER_CHOICES,
  LEGEND_WORDS,
  layerInfoLabel,
  mapLegends,
  OVERLAY_LAYERS,
  switchOverlay,
  privacyPolicy,
  RESEND_CODE_COOLDOWN_SECONDS,
} from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { getPermissionsAsync, requestPermissionsAsync } from 'expo-notifications';
import type { ComponentProps, ReactElement } from 'react';
import type { TestInstance } from 'test-renderer';

import { LegalScreen } from '../about/LegalScreen';
import { BoardScreen } from '../board/BoardScreen';
import type { BoardEntry } from '../board/boardModel';
import { OutList } from '../board/components/OutList';
import { ChatRadioContext } from '../chat/ChatRadio';
import { ChatScreen } from '../chat/ChatScreen';
import { ShapeBubble } from '../chat/components';
import { shapeCopy } from '../chat/shapes';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { CheckInScreen, WHERE_ARE_YOU_HUNTING } from '../checkin/CheckInScreen';
import { clubCopy } from '../club/copy';
import { ClubEntitlementContext } from '../club/entitlement';
import { JoinClubScreen } from '../club/JoinClubScreen';
import { SignInScreen } from '../club/SignInScreen';
import { DownloadAreaSheet } from '../map/components/DownloadAreaSheet';
import {
  BACK_TO_LAYERS,
  LayersSheet,
  RESET_LAYERS,
  SAVED_ON_THIS_PHONE,
} from '../map/components/LayersSheet';
import { ASK_FOR_A_HAND } from '../safety/wording';
import { CHANGE_MODE } from '../checkin/modes';
import { MapBottomSheet } from '../map/components/MapBottomSheet';
import { MapLegend } from '../map/components/MapLegend';
import { ShapeOverlayBanner } from '../map/components/ShapeOverlayBanner';
import { COMPASS_WORDS, MapCompass } from '../map/components/MapCompass';
import { CONTROL_LABELS, MapControls } from '../map/components/MapControls';
import { HunterMarker } from '../map/components/HunterMarker';
import { MapPill, PARTY_LINK } from '../map/components/MapPill';
import { PHONE_WARNINGS_FIXTURE } from '../test-utils/phoneWarnings';
import { OpenStandMarker } from '../map/components/OpenStandMarker';
import type { MapPack } from '../map/mapPacks';
import { onboardingCopy } from '../onboarding/copy';
import { nameCopy } from '../profile/copy';
import { PermissionsStep } from '../onboarding/PermissionsStep';
import { radioCopy } from '../radio/copy';
import { PairRadioScreen } from '../radio/ui/PairRadioScreen';
import { a11yProblems, setLargeText, setPhoneTextAt100 } from '../test-utils/a11yAudit';
import { CHAT_DALE, DALE_ROUTE_ITEM, fakeChatRadio } from '../test-utils/chatFixtures';
import { checkInRadio } from '../test-utils/checkInFixtures';
import { answerPermissionAlerts } from '../test-utils/alerts';
import { clubWrapper } from '../test-utils/clubFixture';
import { fakeBle } from '../test-utils/fakeBleManager';
import { placePhone } from '../test-utils/fakeMapLibre';
import {
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  partyJoinUrl,
} from '../test-utils/fakeClubApi';
import {
  NOW,
  UNTIL_SUNSET_FIXTURE,
  hunterFixture,
  layersSheetChoices,
  openStandFixture,
  sheetFixture,
} from '../test-utils/mapFixtures';
import { renderWithRadio } from '../test-utils/renderWithRadio';
import { resetBluetoothForTests } from '../test-utils/resetBluetooth';
import { uiText } from '../theme';
import { inTheme, mapPictureColors, offThemeColors } from '../test-utils/themeAudit';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'expo-notifications',
  () => jest.requireActual('../test-utils/fakeNotifications').fakeNotificationsModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
// The board's map is the shared map layers (map colours stay fixed); its list pane is under test.
jest.mock('../board/components/BoardMap', () => ({ BoardMap: () => null }));

beforeEach(() => {
  resetBluetoothForTests();
  setLargeText();
});

const NEAR = { lat: 40.8, lon: -77.85 };

const signedOut = () => ({
  session: fakeSession(false),
  api: fakeClubApi(),
  secrets: memorySecureStorage(),
});

const pack = (id: string, status: MapPack['status']): MapPack => ({
  id,
  name: `Zone ${id}`,
  bounds: [-94.1, 45.9, -93.9, 46.1],
  minZoom: 10,
  maxZoom: 16,
  source: 'usgs-topo',
  sizeBytes: 12_000_000,
  tileCount: 400,
  status,
  createdAt: NOW,
  downloadedAt: status === 'complete' ? NOW : null,
});

const overdue: BoardEntry = {
  node: 1,
  name: 'Cody Hart',
  place: 'Creek Stand',
  since: NOW - 3 * 3_600_000,
  overdueAt: NOW - 600_000,
  overdue: true,
};

type Case = {
  /** The screen, before any theme wraps it. */
  ui: () => ReactElement | Promise<ReactElement>;
  /** Text that shows once the screen has drawn (the theme loads first); unset: a button. */
  ready: string | RegExp | undefined;
  /** Presses and typing that bring the screen to the state under test. */
  then?: () => Promise<void>;
  /** Needs a radio (RadioProvider with the fake radio). */
  radio?: boolean;
  /** Spoken labels that must still be there: buttons, switches, then fields. */
  buttons?: readonly (string | RegExp)[];
  switches?: readonly string[];
  fields?: readonly string[];
  /** Drawn on the map: its own picture's colours (mapPictureColors) are allowed in its theme. */
  onMap?: boolean;
};

/** The Layers sheet with three saved areas (one done, one coming down, one failed). */
const layersProps = (): ComponentProps<typeof LayersSheet> => ({
  visible: true,
  ...layersSheetChoices(),
  choices: chooseBasemap(switchOverlay(DEFAULT_LAYER_CHOICES, 'hunters', false), 'topo'),
  packs: [pack('a', 'complete'), pack('b', 'downloading'), pack('c', 'failed')],
  progress: { b: 40 },
  saving: { onDownload: jest.fn(), onDelete: jest.fn() },
  onClose: jest.fn(),
});

/** Public land on, its legend chip folded or open (the Map tab's, as the shot shows it). */
const PUBLIC_LAND = OVERLAY_LAYERS.publicLand.label;
const publicLandLegend = (open: boolean) => (
  <MapLegend
    legends={mapLegends(
      switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true),
      [],
      open ? ['publicLand'] : [],
    )}
    onToggle={jest.fn()}
    onHide={jest.fn()}
  />
);

/** The Layers sheet's row that opens its saved areas (its name starts the spoken label). */
const SAVED_ROW = new RegExp(`^${SAVED_ON_THIS_PHONE}`);

/** Opens the saved areas from the Layers sheet. */
const openSaved = async () => {
  await fireEvent.press(screen.getByRole('button', { name: SAVED_ROW }));
  await screen.findByRole('button', { name: BACK_TO_LAYERS });
};

const CASES: Record<string, Case> = {
  'map controls (Layers and Reset the map)': {
    ui: () => <MapControls onLayers={jest.fn()} onReset={jest.fn()} />,
    ready: undefined,
    buttons: [CONTROL_LABELS.layers, CONTROL_LABELS.reset],
  },
  'map compass, turned': {
    ui: () => <MapCompass bearing={30} onPress={jest.fn()} />,
    ready: undefined,
    buttons: [COMPASS_WORDS.label],
  },
  'map bottom sheet, checked in, half open': {
    ui: () => (
      <MapBottomSheet
        {...sheetFixture({
          detent: 'half',
          hunters: [hunterFixture(2)],
          nearestStand: {
            stand: { meshId: 1, name: 'Ridge Ladder', position: NEAR },
            distance: null,
          },
        })}
        state="checkedIn"
        place={{ kind: 'moving' }}
        checkedInAt={0}
        now={60_000}
        onCheckOut={jest.fn()}
        onChangeMode={jest.fn()}
      />
    ),
    ready: 'Check Out',
    buttons: [
      ASK_FOR_A_HAND,
      'Check Out',
      CHANGE_MODE,
      'Log a harvest. Private',
      'Nearest stand: Ridge Ladder',
    ],
  },
  'map bottom sheet, not checked in (no stand needed)': {
    ui: () => (
      <MapBottomSheet
        {...sheetFixture({ audience: 'club' })}
        state="notCheckedIn"
        onCheckIn={jest.fn()}
      />
    ),
    ready: 'Check In',
    buttons: ['Check In', ASK_FOR_A_HAND],
  },
  'map pill, mesh heard, card open with the full readout': {
    ui: () => (
      <MapPill
        groupLabel="Pine Ridge Hunt Club"
        mesh={{ radioConnected: true, radioCount: 3, lastHeardAt: NOW - 12_000 }}
        now={NOW}
        next={UNTIL_SUNSET_FIXTURE!}
        readout={conditionsReadout({
          place: { lat: 46, lon: -94 },
          now: NOW,
          windMph: 6,
          windFromDeg: 315,
          temperatureF: 34,
        })}
        weatherUpdated={{ short: 'Updated 3 hr ago', spoken: 'forecast updated 3 hours ago' }}
        overdueAt={{ short: '5:08 PM', spoken: '5:08 PM' }}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Pine Ridge Hunt Club',
    buttons: [
      `Pine Ridge Hunt Club. ${UNTIL_SUNSET_FIXTURE!.spoken}. Mesh: 3 radios, heard 12s ago`,
      PARTY_LINK,
    ],
  },
  'map pill, no radio link, a phone warning on its card': {
    ui: () => (
      <MapPill
        groupLabel="Party"
        mesh={{ radioConnected: false, radioCount: 0, lastHeardAt: null }}
        now={NOW}
        next={UNTIL_SUNSET_FIXTURE!}
        readout={conditionsReadout({ place: null, now: NOW })}
        warnings={PHONE_WARNINGS_FIXTURE}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Party',
    buttons: PHONE_WARNINGS_FIXTURE.map((w) => w.action.label),
  },
  'map pill, mesh gone quiet, nothing known': {
    ui: () => (
      <MapPill
        groupLabel="Party"
        mesh={{ radioConnected: true, radioCount: 2, lastHeardAt: NOW - 15 * 60_000 }}
        now={NOW}
        next={{ short: 'Sunset —', spoken: 'Sunset not known' }}
        readout={conditionsReadout({ place: null, now: NOW })}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Party',
    buttons: ['Party. Sunset not known. No radios heard for 15 min', PARTY_LINK],
  },
  'hunter and stand markers, fresh, stale and faded': {
    ui: () => (
      <>
        <HunterMarker hunter={hunterFixture(0)} now={NOW} />
        <HunterMarker hunter={hunterFixture(5, { id: 'b', displayName: 'Ray T.' })} now={NOW} />
        <HunterMarker hunter={hunterFixture(30, { id: 'c', displayName: 'June H.' })} now={NOW} />
        <OpenStandMarker stand={openStandFixture} />
      </>
    ),
    ready: 'Ridge Stand',
  },
  'check in, a club with stands': {
    ui: () => (
      <CheckInRadioContext.Provider value={checkInRadio('club')}>
        <CheckInScreen />
      </CheckInRadioContext.Provider>
    ),
    ready: WHERE_ARE_YOU_HUNTING,
    buttons: ['Slide to check in'],
  },
  'chat with no radio': {
    ui: () => <ChatScreen />,
    ready: radioCopy.needsRadio.chat,
    buttons: [radioCopy.pair.title],
  },
  'chat with Dale, the Share on map menu open': {
    ui: () => (
      <ChatRadioContext.Provider value={fakeChatRadio()}>
        <ChatScreen opening={{ peer: CHAT_DALE, attaching: true }} />
      </ChatRadioContext.Provider>
    ),
    ready: shapeCopy.pinHere,
    buttons: [shapeCopy.pinHere, shapeCopy.pinOnMap, shapeCopy.line, shapeCopy.area],
  },
  "chat, Dale's shared line": {
    ui: () => <ShapeBubble item={DALE_ROUTE_ITEM} onShow={jest.fn()} />,
    ready: DALE_ROUTE_ITEM.shape.label!,
    buttons: [`${shapeCopy.showOnMap}: ${DALE_ROUTE_ITEM.shape.label}`],
  },
  'map, From chat with Dale': {
    ui: () => <ShapeOverlayBanner name="Dale" onHide={jest.fn()} style={undefined} />,
    ready: shapeCopy.overlay('Dale'),
    onMap: true,
    buttons: [shapeCopy.hideSpoken('Dale')],
  },
  'map legend, public land folded': {
    ui: () => publicLandLegend(false),
    ready: PUBLIC_LAND,
    onMap: true,
  },
  'map legend, public land open': {
    ui: () => publicLandLegend(true),
    ready: PUBLIC_LAND,
    onMap: true,
    buttons: [LEGEND_WORDS.hide(PUBLIC_LAND)],
  },
  'check in with no radio': {
    ui: () => <CheckInScreen />,
    ready: radioCopy.needsRadio.checkIn,
    buttons: [radioCopy.pair.title],
  },
  'permissions, after answering': {
    ui: () => {
      answerPermissionAlerts();
      placePhone({ lat: 46, lon: -94 });
      jest.mocked(getPermissionsAsync).mockResolvedValue({ granted: false } as never);
      jest.mocked(requestPermissionsAsync).mockResolvedValue({ granted: false } as never);
      return <PermissionsStep onNext={jest.fn()} />;
    },
    ready: onboardingCopy.permissions.title,
    then: async () => {
      await fireEvent.press(
        screen.getByRole('button', { name: onboardingCopy.permissions.allow.location }),
      );
      await screen.findByText(onboardingCopy.permissions.allowed);
      await fireEvent.press(
        screen.getByRole('button', { name: onboardingCopy.permissions.allow.notifications }),
      );
      await screen.findByText(onboardingCopy.permissions.notAllowed);
    },
    buttons: [onboardingCopy.permissions.allow.notifications, onboardingCopy.permissions.continue],
  },
  'sign in, email': {
    ui: async () => (await clubWrapper(signedOut())).wrap(<SignInScreen onDone={jest.fn()} />),
    ready: clubCopy.signIn.intro,
    buttons: [clubCopy.signIn.sendCode],
    fields: [clubCopy.signIn.email],
  },
  'sign in, code, with an error': {
    ui: async () => {
      const services = signedOut();
      jest
        .mocked(services.session.requestCode)
        .mockResolvedValue({ kind: 'signIn', email: 'dale@example.com', session: 's' });
      return (await clubWrapper(services)).wrap(<SignInScreen onDone={jest.fn()} />);
    },
    ready: clubCopy.signIn.intro,
    then: async () => {
      await fireEvent.changeText(screen.getByLabelText(clubCopy.signIn.email), 'dale@example.com');
      await fireEvent.press(screen.getByRole('button', { name: clubCopy.signIn.sendCode }));
      await fireEvent.changeText(
        await screen.findByLabelText(clubCopy.signIn.code('signIn')),
        '12',
      );
      await fireEvent.press(screen.getByRole('button', { name: clubCopy.signIn.confirm }));
      await screen.findByText(clubCopy.signIn.codeIncomplete('signIn'));
    },
    buttons: [
      clubCopy.signIn.confirm,
      clubCopy.signIn.resendIn(RESEND_CODE_COOLDOWN_SECONDS),
      clubCopy.signIn.useOtherEmail,
    ],
    fields: [clubCopy.signIn.code('signIn')],
  },
  'join club': {
    ui: async () =>
      (await clubWrapper(signedOut())).wrap(
        <JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />,
      ),
    ready: clubCopy.join.intro,
    buttons: [clubCopy.join.join],
    fields: [nameCopy.nameLabel, nameCopy.initialsLabel],
  },
  'join club, joined (sign in to finish)': {
    ui: async () =>
      (await clubWrapper(signedOut())).wrap(
        <JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />,
      ),
    ready: clubCopy.join.intro,
    then: async () => {
      await fireEvent.changeText(screen.getByLabelText(nameCopy.nameLabel), 'Max');
      await fireEvent.changeText(screen.getByLabelText(nameCopy.initialsLabel), 'mx');
      await fireEvent.press(screen.getByRole('button', { name: clubCopy.join.join }));
      await screen.findByText(clubCopy.join.joined);
    },
    buttons: [clubCopy.join.signInToFinish, clubCopy.join.done],
  },
  'join club, a party code': {
    ui: async () =>
      (await clubWrapper(signedOut())).wrap(
        <JoinClubScreen url={partyJoinUrl()} onDone={jest.fn()} />,
      ),
    ready: clubCopy.join.notClub,
    buttons: [clubCopy.join.done],
  },
  legal: {
    ui: () => <LegalScreen doc={privacyPolicy} onDone={jest.fn()} />,
    ready: privacyPolicy.title,
    buttons: ['Back'],
  },
  'clubhouse board': {
    ui: () => (
      <ClubEntitlementContext.Provider
        value={{ clubId: 'c1', clubName: 'Oak Ridge', featuresUntil: Date.now() + DAY_MS }}
      >
        <BoardScreen />
      </ClubEntitlementContext.Provider>
    ),
    ready: 'Oak Ridge',
  },
  'clubhouse board, overdue hunter': {
    ui: () => <OutList entries={[overdue]} />,
    ready: 'Cody Hart',
  },
  'clubhouse board, no club subscription': {
    ui: () => <BoardScreen />,
    ready: 'Clubhouse board',
  },
  'map layers, with downloaded areas': {
    ui: () => <LayersSheet {...layersProps()} />,
    ready: SAVED_ON_THIS_PHONE,
    buttons: [
      'Aerial',
      'Topo',
      'Hybrid',
      SAVED_ROW,
      RESET_LAYERS,
      ...Object.values(OVERLAY_LAYERS).map(layerInfoLabel),
      'Close',
    ],
    switches: Object.values(OVERLAY_LAYERS).map((layer) => layer.label),
  },
  'map layers, Hybrid with public land and water on': {
    ui: () => (
      <LayersSheet
        {...layersProps()}
        choices={switchOverlay(
          switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'), 'publicLand', true),
          'water',
          true,
        )}
      />
    ),
    ready: SAVED_ON_THIS_PHONE,
    switches: [OVERLAY_LAYERS.publicLand.label, OVERLAY_LAYERS.water.label],
  },
  'map layers, saved on this phone': {
    ui: () => <LayersSheet {...layersProps()} />,
    ready: SAVED_ON_THIS_PHONE,
    then: () => openSaved(),
    buttons: [BACK_TO_LAYERS, 'Download the map for this area', 'Delete', 'Close'],
  },
  'map layers, none downloaded': {
    ui: () => (
      <LayersSheet
        {...layersProps()}
        choices={chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid')}
        packs={[]}
        progress={{}}
      />
    ),
    ready: SAVED_ON_THIS_PHONE,
    then: async () => {
      await openSaved();
      await screen.findByText('No areas saved yet');
    },
  },
  'download this area': {
    ui: () => (
      <DownloadAreaSheet
        visible
        bounds={[-94.01, 45.99, -93.99, 46.01]}
        overlays={['aerial', 'dem', 'vectors']}
        onStart={jest.fn()}
        onClose={jest.fn()}
      />
    ),
    ready: 'Layers',
    fields: ['Name this area (optional)'],
  },
  'pair your radio, radios found': {
    ui: () => {
      fakeBle.scanResults = [{ id: 'NEAR', rssi: -55, advertising: { localName: 'Near radio' } }];
      return <PairRadioScreen onSkip={jest.fn()} />;
    },
    radio: true,
    ready: radioCopy.pair.title,
    then: async () => {
      await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));
      await screen.findByText('Near radio');
    },
    buttons: [
      `${radioCopy.pair.connect} Near radio, ${radioCopy.signal.strong}`,
      radioCopy.pair.setUpLater,
      radioCopy.repair.openSettings,
    ],
  },
};

/** Draws a case (in a theme, when given) and brings it to its state; returns the tree. */
async function show(
  c: Case,
  theme?: AppThemePreference,
  textSize?: TextSizePreference,
): Promise<TestInstance> {
  const ui = await c.ui();
  const themed = theme ? await inTheme(ui, theme, textSize) : ui;
  const container = c.radio
    ? (await renderWithRadio(themed)).view.container
    : (await render(themed)).container;
  if (c.ready !== undefined) await screen.findAllByText(c.ready);
  else await screen.findAllByRole('button');
  await c.then?.();
  return container;
}

describe('restyled screens at 200 % text', () => {
  it.each(Object.entries(CASES))('%s', async (_name, c) => {
    const container = await show(c);
    expect(a11yProblems(container)).toEqual([]);
    for (const name of c.buttons ?? []) {
      expect(screen.getAllByRole(/^(button|tab)$/, { name }).length).toBeGreaterThan(0);
    }
    for (const name of c.switches ?? []) expect(screen.getByRole('switch', { name })).toBeTruthy();
    for (const label of c.fields ?? []) expect(screen.getByLabelText(label)).toBeTruthy();
  });
});

describe('restyled screens at the app’s own 200 % Text size, the phone at 100 %', () => {
  beforeEach(setPhoneTextAt100);
  afterEach(() => jest.restoreAllMocks());

  it.each(Object.entries(CASES))('%s', async (_name, c) => {
    const { factor } = textScaleFor('200', 1);
    const container = await show(c, 'dark', '200');
    expect(a11yProblems(container, { textFactor: factor })).toEqual([]);
  });

  it('the check itself catches text left at its base size', async () => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    const { factor } = textScaleFor('200', 1);
    expect(factor).toBe(2);
    const container = await show(
      { ui: () => <Text style={uiText('body')}>Creek Stand</Text>, ready: 'Creek Stand' },
      'dark',
      '200',
    );
    expect(a11yProblems(container, { textFactor: factor })).toEqual([
      expect.stringMatching(/Creek Stand.*does not follow the Text size/),
    ]);
  });
});

describe.each(['light', 'red'] as const)('restyled screens in the %s theme', (theme) => {
  it.each(Object.entries(CASES))(`%s uses only ${theme} theme colours`, async (_name, c) => {
    expect(
      offThemeColors(await show(c, theme), theme, c.onMap ? mapPictureColors(theme) : []),
    ).toEqual([]);
  });
});

describe('the theme check', () => {
  it('the check itself catches a colour left over from the dark theme', async () => {
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    const leftover = await show(
      {
        ui: () => (
          <View style={{ backgroundColor: darkTheme.colors.plate }}>
            <LegalScreen doc={privacyPolicy} onDone={jest.fn()} />
          </View>
        ),
        ready: privacyPolicy.title,
      },
      'light',
    );
    expect(offThemeColors(leftover, 'light')).toEqual([
      `View backgroundColor ${darkTheme.colors.plate}`,
    ]);
  });
});
