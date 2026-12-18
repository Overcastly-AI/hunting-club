/** The other restyled screens: onboarding, sign-in, Join club, the board, Legal, the map's sheets. */
import {
  chooseBasemap,
  DAY_MS,
  DEFAULT_LAYER_CHOICES,
  layerInfoLabel,
  OVERLAY_LAYERS,
  switchOverlay,
  privacyPolicy,
  RESEND_CODE_COOLDOWN_SECONDS,
  BACK_TO_LAYERS,
  RESET_LAYERS,
} from '@huntclub/shared';
import { fireEvent, screen } from '@testing-library/react-native';
import { getPermissionsAsync, requestPermissionsAsync } from 'expo-notifications';
import type { ComponentProps } from 'react';

import { LegalScreen } from '../about/LegalScreen';
import { BoardScreen } from '../board/BoardScreen';
import type { BoardEntry } from '../board/boardModel';
import { OutList } from '../board/components/OutList';
import { CheckInScreen } from '../checkin/CheckInScreen';
import { clubCopy } from '../club/copy';
import { ClubEntitlementContext } from '../club/entitlement';
import { JoinClubScreen } from '../club/JoinClubScreen';
import { SignInScreen } from '../club/SignInScreen';
import { DownloadAreaSheet } from '../map/components/DownloadAreaSheet';
import { LayersSheet } from '../map/components/LayersSheet';
import { SAVED_ON_THIS_PHONE } from '../map/components/layers/layersWords';
import { onboardingCopy } from '../onboarding/copy';
import { nameCopy } from '../profile/copy';
import { PermissionsStep } from '../onboarding/PermissionsStep';
import { radioCopy } from '../radio/copy';
import { signalLevelLabel } from '../radio/meshSignal';
import { PairRadioScreen } from '../radio/ui/PairRadioScreen';
import { answerPermissionAlerts } from './alerts';
import { clubWrapper } from './clubFixture';
import { fakeBle } from './fakeBleManager';
import { placePhone } from './fakeMapLibre';
import { fakeClubApi, fakeSession, memorySecureStorage } from './fakeClubApi';
import { clubJoinUrl, partyJoinUrl } from './joinLinks';
import { NOW, layersSheetChoices, layersSheetSaving, mapPackFixture as pack } from './mapFixtures';
import type { Case } from './restyledCase';

const signedOut = () => ({
  session: fakeSession(false),
  api: fakeClubApi(),
  secrets: memorySecureStorage(),
});

const overdue: BoardEntry = {
  node: 1,
  name: 'Cody Hart',
  place: 'Creek Stand',
  since: NOW - 3 * 3_600_000,
  overdueAt: NOW - 600_000,
  overdue: true,
};

/** The Layers sheet with three saved areas (one done, one coming down, one failed). */
const layersProps = (): ComponentProps<typeof LayersSheet> => ({
  visible: true,
  ...layersSheetChoices(),
  choices: chooseBasemap(switchOverlay(DEFAULT_LAYER_CHOICES, 'hunters', false), 'topo'),
  packs: [pack('a', 'complete'), pack('b', 'downloading'), pack('c', 'failed')],
  progress: { b: 40 },
  saving: layersSheetSaving(),
  onClose: jest.fn(),
});

/** The Layers sheet's row that opens its saved areas (its name starts the spoken label). */
const SAVED_ROW = new RegExp(`^${SAVED_ON_THIS_PHONE}`);

/** Opens the saved areas from the Layers sheet. */
const openSaved = async () => {
  await fireEvent.press(screen.getByRole('button', { name: SAVED_ROW }));
  await screen.findByRole('button', { name: BACK_TO_LAYERS });
};

/** The restyled screens off the map. */
export const SCREEN_CASES: Record<string, Case> = {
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
    ready: clubCopy.signIn.reassurance,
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
    ready: clubCopy.signIn.reassurance,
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
        <BoardScreen onLeave={() => undefined} />
      </ClubEntitlementContext.Provider>
    ),
    ready: 'Oak Ridge',
  },
  'clubhouse board, overdue hunter': {
    ui: () => <OutList entries={[overdue]} />,
    ready: 'Cody Hart',
  },
  'clubhouse board, no club subscription': {
    ui: () => <BoardScreen onLeave={() => undefined} />,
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
      `${radioCopy.pair.connect} Near radio, ${signalLevelLabel('strong')}`,
      radioCopy.pair.setUpLater,
      radioCopy.repair.openSettings,
    ],
  },
};
