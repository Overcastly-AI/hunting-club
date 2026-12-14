import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { FakeRadio } from '@huntclub/mesh/testing';
import { BleState } from 'react-native-ble-manager';
import { Linking, PermissionsAndroid } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import { bluetoothAuthorization, isLocationEnabled } from '../../../modules/phone-settings';
import { PERMISSION_FIXES } from '../../permissions/reasons';
import { answerAlerts, answerPermissionAlerts } from '../../test-utils/alerts';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone, asPhoneGranted } from '../../test-utils/platform';
import { fakeBle } from '../../test-utils/fakeBleManager';
import { RADIO_A } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { resetBluetoothForTests } from '../../test-utils/resetBluetooth';
import { radioCopy } from '../copy';
import { signalLevelLabel } from '../meshSignal';
import { PairRadioScreen } from '../ui/PairRadioScreen';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

beforeEach(() => {
  jest.restoreAllMocks();
  // React Native's Linking methods are jest.fn()s already: a spy on one keeps earlier tests' calls.
  jest.clearAllMocks();
  resetBluetoothForTests();
  resetPhoneSettings();
});

async function renderScreen({ radio = new FakeRadio(RADIO_A), skippable = false } = {}) {
  const onDone = jest.fn();
  const onSkip = jest.fn();
  const { store } = await renderWithRadio(
    <PairRadioScreen onDone={onDone} {...(skippable ? { onSkip } : {})} />,
    { radio },
  );
  return { store, onDone, onSkip };
}

const NEAR_RADIO = { id: 'NEAR', rssi: -55, advertising: { localName: 'Near radio' } };
const pressButton = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole('button', { name }));
/** Finds radios and waits for Near radio's row. */
async function findNear() {
  fakeBle.scanResults = [NEAR_RADIO];
  await pressButton(radioCopy.pair.findRadios);
  return screen.findByRole('button', { name: /^Connect Near radio/ });
}

describe('PairRadioScreen', () => {
  it('shows the pairing PIN helper and Forget and re-pair help before any scan', async () => {
    await renderScreen();
    expect(screen.getByText(radioCopy.pin.title)).toBeTruthy();
    expect(screen.getByText(MESHTASTIC_BLE.defaultFixedPin)).toBeTruthy();
    expect(screen.getByText(radioCopy.repair.title)).toBeTruthy();
  });

  it('finds radios by name and signal, connects with one tap and remembers the radio', async () => {
    fakeBle.scanResults = [
      { id: 'FAR', rssi: -95, advertising: { localName: 'Far radio' } },
      { id: 'NEAR', rssi: -55, advertising: { localName: 'Near radio' } },
    ];
    const { store, onDone } = await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    const near = await screen.findByRole('button', {
      name: `${radioCopy.pair.connect} Near radio, ${signalLevelLabel('strong')}`,
    });
    expect(
      screen.getByRole('button', {
        name: `${radioCopy.pair.connect} Far radio, ${signalLevelLabel('weak')}`,
      }),
    ).toBeTruthy();

    await fireEvent.press(near);

    expect(await screen.findByText(radioCopy.link.ready)).toBeTruthy();
    expect(store.value).toEqual(
      expect.objectContaining({ peripheralId: 'NEAR', name: 'Near radio' }),
    );

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.done }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says so when no radios are found', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));
    // The scan times out with nothing heard.
    await act(() => fakeBle.stopScanEvent.emit({}));
    expect(await screen.findByText(radioCopy.pair.noneFound)).toBeTruthy();
  });
});

describe('PairRadioScreen', () => {
  it('after "Not now" or a refusal, says how to allow Bluetooth and opens Settings', async () => {
    answerAlerts(PERMISSION_BUTTONS.notNow);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    expect(await screen.findByText(BLUETOOTH_PERMISSION_COPY.deniedBody)).toBeTruthy();
    expect(screen.getByText(BLUETOOTH_PERMISSION_COPY.deniedTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: PERMISSION_BUTTONS.openSettings }));
    expect(openSettings).toHaveBeenCalled();
  });

  it('Android 11 and older with the Location switch off: explains, and opens Location settings', async () => {
    asPhoneGranted('android', 30);
    jest.mocked(isLocationEnabled).mockReturnValue(false);
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue();
    await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    expect(await screen.findByText(PERMISSION_FIXES.locationSwitch.title)).toBeTruthy();
    expect(screen.getByText(PERMISSION_FIXES.locationSwitch.body)).toBeTruthy();
    expect(fakeBle.calls.some((c) => c.startsWith('scan'))).toBe(false);
    await fireEvent.press(
      screen.getByRole('button', { name: PERMISSION_FIXES.locationSwitch.open }),
    );
    expect(sendIntent).toHaveBeenCalledWith('android.settings.LOCATION_SOURCE_SETTINGS');
  });

  it('Android 12+ searches with the Location switch off (Nearby devices needs no location)', async () => {
    asPhoneGranted('android', 31);
    jest.mocked(isLocationEnabled).mockReturnValue(false);
    await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    expect(await screen.findByText(radioCopy.pair.searching)).toBeTruthy();
    expect(screen.queryByText(PERMISSION_FIXES.locationSwitch.title)).toBeNull();
  });
});

describe('PairRadioScreen: Open Bluetooth settings', () => {
  it('Android opens the Bluetooth page, and the app page if that will not open', async () => {
    asPhone('android');
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue();
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderScreen();
    await pressButton(radioCopy.repair.openSettings);
    expect(sendIntent).toHaveBeenCalledWith('android.settings.BLUETOOTH_SETTINGS');
    expect(openSettings).not.toHaveBeenCalled();

    sendIntent.mockRejectedValue(new Error('no activity'));
    await pressButton(radioCopy.repair.openSettings);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it("iOS opens the app's own Settings page (iOS has no link to Bluetooth)", async () => {
    asPhone('ios');
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue();
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderScreen();
    await pressButton(radioCopy.repair.openSettings);
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(sendIntent).not.toHaveBeenCalled();
  });
});

describe('PairRadioScreen: permission and Bluetooth before a search', () => {
  // Continue to the explanation, Not now to the offer of Settings after a refusal.
  beforeEach(() => answerPermissionAlerts());

  it.each(['ios', 'android'] as const)(
    '%s, Bluetooth switched off: says so and never scans',
    async (os) => {
      asPhoneGranted(os);
      jest.mocked(bluetoothAuthorization).mockReturnValue('granted');
      fakeBle.state = BleState.Off;
      await renderScreen();
      await pressButton(radioCopy.pair.findRadios);
      expect(await screen.findByText(radioCopy.permissions.bluetoothOff)).toBeTruthy();
      expect(fakeBle.calls.some((c) => c.startsWith('scan'))).toBe(false);
    },
  );

  it('Android 14 refusing Nearby devices: shows how to allow it, never scans', async () => {
    asPhone('android', 34);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const request = jest
      .spyOn(PermissionsAndroid, 'requestMultiple')
      .mockResolvedValue({} as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>);
    await renderScreen();
    await pressButton(radioCopy.pair.findRadios);
    expect(await screen.findByText(BLUETOOTH_PERMISSION_COPY.deniedBody)).toBeTruthy();
    expect(request).toHaveBeenCalledWith(
      expect.arrayContaining([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      ]),
    );
    expect(fakeBle.calls.some((c) => c.startsWith('scan'))).toBe(false);
  });

  it('iOS asked for the first time and refusing: shows how to allow it', async () => {
    asPhone('ios');
    jest.mocked(bluetoothAuthorization).mockReturnValue('notDetermined');
    fakeBle.state = BleState.Unauthorized;
    await renderScreen();
    await pressButton(radioCopy.pair.findRadios);
    expect(await screen.findByText(BLUETOOTH_PERMISSION_COPY.deniedBody)).toBeTruthy();
    // Starting Bluetooth is what showed the iOS prompt.
    expect(fakeBle.calls).toContain('start');
  });
});

describe('PairRadioScreen: searching', () => {
  it('a search that fails to start ends quietly: Find radios again, none found', async () => {
    fakeBle.failNext.scan = 'Scan failed';
    await renderScreen();
    await pressButton(radioCopy.pair.findRadios);
    expect(await screen.findByText(radioCopy.pair.noneFound)).toBeTruthy();
    expect(screen.getByRole('button', { name: radioCopy.pair.findRadios })).toBeEnabled();
  });

  it('offers Search again once the search ends with radios listed', async () => {
    await renderScreen();
    await findNear();
    await act(() => fakeBle.stopScanEvent.emit({}));
    expect(screen.getByRole('button', { name: radioCopy.pair.searchAgain })).toBeTruthy();
  });
});

describe('PairRadioScreen: connecting', () => {
  it('says Connecting on the radio tapped and holds the other buttons until it answers', async () => {
    const radio = new FakeRadio(RADIO_A);
    jest.spyOn(radio, 'connect').mockReturnValue(new Promise(() => undefined));
    await renderScreen({ radio });
    await fireEvent.press(await findNear());
    expect(screen.getByText(radioCopy.pair.connecting)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Connect Near radio/ })).toBeDisabled();
    // The search stopped as the connect began.
    expect(screen.getByRole('button', { name: radioCopy.pair.searchAgain })).toBeDisabled();
  });

  it.each(['ios', 'android'] as const)(
    '%s: a failed connect says to check the PIN, a failed save says so instead',
    async (os) => {
      asPhoneGranted(os);
      const radio = new FakeRadio(RADIO_A);
      jest.spyOn(radio, 'connect').mockRejectedValueOnce(new Error('Wrong PIN'));
      const { store } = await renderScreen({ radio });
      await fireEvent.press(await findNear());
      expect(await screen.findByText(radioCopy.pair.failed)).toBeTruthy();
      jest.spyOn(store, 'save').mockRejectedValueOnce(new Error('SQLITE_FULL'));
      await pressButton(/^Connect Near radio/);
      expect(await screen.findByText(radioCopy.pair.notSaved)).toBeTruthy();
      expect(screen.queryByText(radioCopy.pair.failed)).toBeNull();
      expect(store.value).toBeNull();
    },
  );
});

describe('PairRadioScreen: a paired radio', () => {
  it('Set up later skips pairing in onboarding, and goes once a radio is linked', async () => {
    const { onSkip } = await renderScreen({ skippable: true });
    await pressButton(radioCopy.pair.setUpLater);
    expect(onSkip).toHaveBeenCalledTimes(1);
    await fireEvent.press(await findNear());
    await screen.findByText(radioCopy.link.ready);
    expect(screen.queryByRole('button', { name: radioCopy.pair.setUpLater })).toBeNull();
  });

  it('Forget this radio clears it, and the search comes back', async () => {
    const { store } = await renderScreen();
    await fireEvent.press(await findNear());
    await screen.findByText(radioCopy.link.ready);
    await pressButton(radioCopy.repair.forgetHere);
    expect(await screen.findByRole('button', { name: radioCopy.pair.findRadios })).toBeTruthy();
    expect(store.value).toBeNull();
  });

  it('says the phone and radio need to pair again when the link says so', async () => {
    const radio = new FakeRadio(RADIO_A);
    let repairNeeded = () => undefined as void;
    Object.assign(radio, {
      onRepairNeeded: (cb: () => void) => ((repairNeeded = cb), () => undefined),
    });
    await renderScreen({ radio });
    await fireEvent.press(await findNear());
    await screen.findByText(radioCopy.link.ready);
    await act(async () => repairNeeded());
    expect(screen.getByText(radioCopy.repair.needed)).toBeTruthy();
    // Its own Open Bluetooth settings, beside the one in the help card.
    expect(screen.getAllByRole('button', { name: radioCopy.repair.openSettings })).toHaveLength(2);
  });
});
