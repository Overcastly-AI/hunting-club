// Pair a radio: permission and Bluetooth before a search, searching, connecting, a paired radio.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { FakeRadio } from '@huntclub/mesh/testing';
import { BleState } from 'react-native-ble-manager';
import { PermissionsAndroid } from 'react-native';

import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import { bluetoothAuthorization } from '../../../modules/phone-settings';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import { asPhone, asPhoneGranted } from '../../test-utils/platform';
import { fakeBle } from '../../test-utils/fakeBleManager';
import { RADIO_A } from '../../test-utils/radioFixtures';
import { radioCopy } from '../copy';
import {
  findNear,
  pairRadioHooks,
  pressButton,
  renderPairRadioScreen,
} from '../../test-utils/pairRadio';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

pairRadioHooks();

describe('PairRadioScreen: permission and Bluetooth before a search', () => {
  // Continue to the explanation, Not now to the offer of Settings after a refusal.
  beforeEach(() => answerPermissionAlerts());

  it.each(['ios', 'android'] as const)(
    '%s, Bluetooth switched off: says so and never scans',
    async (os) => {
      asPhoneGranted(os);
      jest.mocked(bluetoothAuthorization).mockReturnValue('granted');
      fakeBle.state = BleState.Off;
      await renderPairRadioScreen();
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
    await renderPairRadioScreen();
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
    await renderPairRadioScreen();
    await pressButton(radioCopy.pair.findRadios);
    expect(await screen.findByText(BLUETOOTH_PERMISSION_COPY.deniedBody)).toBeTruthy();
    // Starting Bluetooth is what showed the iOS prompt.
    expect(fakeBle.calls).toContain('start');
  });
});

describe('PairRadioScreen: searching', () => {
  it('a search that fails to start ends quietly: Find radios again, none found', async () => {
    fakeBle.failNext.scan = 'Scan failed';
    await renderPairRadioScreen();
    await pressButton(radioCopy.pair.findRadios);
    expect(await screen.findByText(radioCopy.pair.noneFound)).toBeTruthy();
    expect(screen.getByRole('button', { name: radioCopy.pair.findRadios })).toBeEnabled();
  });

  it('offers Search again once the search ends with radios listed', async () => {
    await renderPairRadioScreen();
    await findNear();
    await act(() => fakeBle.stopScanEvent.emit({}));
    expect(screen.getByRole('button', { name: radioCopy.pair.searchAgain })).toBeTruthy();
  });
});

describe('PairRadioScreen: connecting', () => {
  it('says Connecting on the radio tapped and holds the other buttons until it answers', async () => {
    const radio = new FakeRadio(RADIO_A);
    jest.spyOn(radio, 'connect').mockReturnValue(new Promise(() => undefined));
    await renderPairRadioScreen({ radio });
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
      const { store } = await renderPairRadioScreen({ radio });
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
    const { onSkip } = await renderPairRadioScreen({ skippable: true });
    await pressButton(radioCopy.pair.setUpLater);
    expect(onSkip).toHaveBeenCalledTimes(1);
    await fireEvent.press(await findNear());
    await screen.findByText(radioCopy.link.ready);
    expect(screen.queryByRole('button', { name: radioCopy.pair.setUpLater })).toBeNull();
  });

  it('Forget this radio clears it, and the search comes back', async () => {
    const { store } = await renderPairRadioScreen();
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
    await renderPairRadioScreen({ radio });
    await fireEvent.press(await findNear());
    await screen.findByText(radioCopy.link.ready);
    await act(async () => repairNeeded());
    expect(screen.getByText(radioCopy.repair.needed)).toBeTruthy();
    // Its own Open Bluetooth settings, beside the one in the help card.
    expect(screen.getAllByRole('button', { name: radioCopy.repair.openSettings })).toHaveLength(2);
  });
});
