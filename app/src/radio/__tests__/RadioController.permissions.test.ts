// Characterization tests (docs/QUALITY_BAR.md section 8): RadioController with the app's own
// Bluetooth permission check (permissions/bluetooth) on iOS and Android, a remembered radio at
// launch. Waiting on the permission never links and never starts the background link.
import { FakeRadio } from '@huntclub/mesh/testing';
import { PermissionsAndroid } from 'react-native';

import { bluetoothAuthorization } from '../../../modules/phone-settings';
import { bluetoothAccess } from '../../permissions/bluetooth';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import { controllerPhone, untilSnapshot } from '../../test-utils/radioController';
import { RADIO_A, REMEMBERED_RADIO, memoryStore } from '../../test-utils/radioFixtures';
import { resetBluetoothForTests } from '../../test-utils/resetBluetooth';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

beforeEach(() => {
  resetBluetoothForTests();
  resetPhoneSettings();
});
afterEach(() => jest.restoreAllMocks());

describe("RadioController with the app's own Bluetooth check (permissions/bluetooth)", () => {
  /** A remembered radio, checked with the app's real bluetoothAccess on this phone. */
  async function launch() {
    const radio = new FakeRadio(RADIO_A);
    const phone = controllerPhone(radio, memoryStore(REMEMBERED_RADIO), 1, { bluetoothAccess });
    await phone.controller.init();
    return phone;
  }
  const androidAllows = (allowed: readonly string[]) =>
    jest
      .spyOn(PermissionsAndroid, 'check')
      .mockImplementation(async (permission) => allowed.includes(permission));
  const P = PermissionsAndroid.PERMISSIONS;

  // Android not allowed may be never asked or reset: the app explains and asks, as iOS not asked.
  it.each([
    ['Android 14, Nearby devices allowed', 34, [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT], 'ready'],
    ['Android 14, Nearby devices not allowed', 34, [P.BLUETOOTH_SCAN], 'permissionNeeded'],
    ['Android 12, Nearby devices not allowed', 31, [], 'permissionNeeded'],
    ['Android 11, location allowed', 30, [P.ACCESS_FINE_LOCATION], 'ready'],
    [
      'Android 11, location not allowed (Nearby devices irrelevant)',
      30,
      [P.BLUETOOTH_CONNECT],
      'permissionNeeded',
    ],
  ] as const)('%s: %s', async (_name, api, allowed, link) => {
    asPhone('android', api);
    androidAllows(allowed);
    const { controller } = await launch();
    await untilSnapshot(controller, (s) => s.link === link);
    await controller.dispose();
  });

  it.each([
    ['not asked yet', 'notDetermined', 'permissionNeeded'],
    ['refused', 'denied', 'permissionDenied'],
    ['allowed', 'granted', 'ready'],
    // Without the phone-settings module, and Bluetooth not started: carry on (never ask to check).
    ['unknown (no module)', null, 'ready'],
  ] as const)('iOS, Bluetooth %s: %s', async (_name, authorization, link) => {
    asPhone('ios');
    jest.mocked(bluetoothAuthorization).mockReturnValue(authorization);
    const { controller, background } = await launch();
    await untilSnapshot(controller, (s) => s.link === link);
    // Waiting on the permission never starts the background link.
    expect(background.running).toBe(link === 'ready');
    await controller.dispose();
  });
});
