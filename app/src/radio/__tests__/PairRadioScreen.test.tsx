import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import { isLocationEnabled } from '../../../modules/phone-settings';
import { PERMISSION_FIXES } from '../../permissions/reasons';
import { expectTapTarget } from '../../test-utils/a11yAudit';
import { answerAlerts } from '../../test-utils/alerts';
import { asPhone, asPhoneGranted } from '../../test-utils/platform';
import { fakeBle } from '../../test-utils/fakeBleManager';
import { radioCopy } from '../copy';
import { signalLevelLabel } from '../meshSignal';
import { pairRadioHooks, pressButton, renderPairRadioScreen } from '../../test-utils/pairRadio';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

pairRadioHooks();

describe('PairRadioScreen', () => {
  it('shows one help card, the pairing PIN then Forget and re-pair, before any scan', async () => {
    await renderPairRadioScreen();
    expect(screen.getByRole('header', { name: radioCopy.pairHelp.title })).toBeTruthy();
    expect(screen.getByText(MESHTASTIC_BLE.defaultFixedPin)).toBeTruthy();
    expect(screen.getByText(radioCopy.repair.body)).toBeTruthy();
    expect(screen.getByRole('button', { name: radioCopy.repair.openSettings })).toBeTruthy();
  });

  it('finds radios by name and signal, connects with one tap and remembers the radio', async () => {
    fakeBle.scanResults = [
      { id: 'FAR', rssi: -95, advertising: { localName: 'Far radio' } },
      { id: 'NEAR', rssi: -55, advertising: { localName: 'Near radio' } },
    ];
    const { store, onDone } = await renderPairRadioScreen();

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
    await renderPairRadioScreen();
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
    await renderPairRadioScreen();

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
    await renderPairRadioScreen();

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
    await renderPairRadioScreen();

    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.findRadios }));

    expect(await screen.findByText(radioCopy.pair.searching)).toBeTruthy();
    expect(screen.queryByText(PERMISSION_FIXES.locationSwitch.title)).toBeNull();
  });
});

describe('PairRadioScreen: Open Bluetooth settings', () => {
  it('reaches the tap-target floor', async () => {
    await renderPairRadioScreen();
    expectTapTarget(screen.getByRole('button', { name: radioCopy.repair.openSettings }));
  });

  it('Android opens the Bluetooth page, and the app page if that will not open', async () => {
    asPhone('android');
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue();
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderPairRadioScreen();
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
    await renderPairRadioScreen();
    await pressButton(radioCopy.repair.openSettings);
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(sendIntent).not.toHaveBeenCalled();
  });
});
