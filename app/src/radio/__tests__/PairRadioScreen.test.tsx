import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Linking, PermissionsAndroid } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import { isLocationEnabled } from '../../../modules/phone-settings';
import { PERMISSION_FIXES } from '../../permissions/reasons';
import { answerAlerts } from '../../test-utils/alerts';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import { fakeBle } from '../../test-utils/fakeBleManager';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { resetBluetoothForTests } from '../../test-utils/resetBluetooth';
import { radioCopy } from '../copy';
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
  resetBluetoothForTests();
  resetPhoneSettings();
});

async function renderScreen() {
  const onDone = jest.fn();
  const { store } = await renderWithRadio(<PairRadioScreen onDone={onDone} />);
  return { store, onDone };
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
      name: `${radioCopy.pair.connect} Near radio, ${radioCopy.signal.strong}`,
    });
    expect(
      screen.getByRole('button', {
        name: `${radioCopy.pair.connect} Far radio, ${radioCopy.signal.weak}`,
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
    asPhone('android', 30);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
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
    asPhone('android', 31);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    jest.mocked(isLocationEnabled).mockReturnValue(false);
    await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    expect(await screen.findByText(radioCopy.pair.searching)).toBeTruthy();
    expect(screen.queryByText(PERMISSION_FIXES.locationSwitch.title)).toBeNull();
  });
});
