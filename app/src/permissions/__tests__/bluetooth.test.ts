import { Linking, PermissionsAndroid, Platform } from 'react-native';

import { bluetoothAuthorization, isLocationEnabled } from '../../../modules/phone-settings';
import { answerAlerts } from '../../test-utils/alerts';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import { fakeBle, resetFakeBle } from '../../test-utils/fakeBleManager';
import { ensureBleStarted, resetBleStartedForTests } from '../../radio/bleManager';
import { PERMISSION_BUTTONS } from '../askPermission';
import {
  androidBluetoothPermissions,
  bluetoothAccess,
  BLUETOOTH_PERMISSION_COPY,
  BLUETOOTH_PERMISSION_COPY_BY_OS,
  ensureBluetoothPermission,
  mayStartRadioService,
  resetBluetoothPermissionForTests,
} from '../bluetooth';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

// The phone-settings module is missing in Jest; tests that need it say what it reads.
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);
const iosAuthorization = jest.mocked(bluetoothAuthorization);

const P = PermissionsAndroid.PERMISSIONS;
/** Lets pending promise chains run (the explanation, Bluetooth starting). */
const flushPromises = () => new Promise((resolve) => setImmediate(resolve));
const names = (api: number) => androidBluetoothPermissions(api).map((r) => r.permission);

beforeEach(() => {
  jest.restoreAllMocks();
  resetFakeBle();
  resetBleStartedForTests();
  resetBluetoothPermissionForTests();
  resetPhoneSettings();
});

describe('androidBluetoothPermissions', () => {
  it('asks for Nearby devices (scan + connect) and notifications on Android 13+', () => {
    expect(names(34)).toEqual([P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT, P.POST_NOTIFICATIONS]);
  });

  it('asks for Nearby devices only on Android 12', () => {
    expect(names(31)).toEqual([P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT]);
  });

  it('asks for location on Android 11 and older, never on newer phones', () => {
    expect(names(30)).toEqual([P.ACCESS_FINE_LOCATION]);
    expect(names(34)).not.toContain(P.ACCESS_FINE_LOCATION);
  });

  it('treats notifications as optional', () => {
    for (const r of androidBluetoothPermissions(34)) {
      expect(r.required).toBe(r.permission !== P.POST_NOTIFICATIONS);
    }
  });
});

describe('mayStartRadioService (the background link)', () => {
  const onAndroid = (api: number, connectAllowed: boolean) => {
    asPhone('android', api);
    return jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(connectAllowed);
  };

  it('Android 14+: checks Nearby devices (BLUETOOTH_CONNECT) before the service starts', async () => {
    const check = onAndroid(34, false);
    await expect(mayStartRadioService()).resolves.toBe(false);
    expect(check).toHaveBeenCalledWith(P.BLUETOOTH_CONNECT);

    check.mockResolvedValue(true);
    await expect(mayStartRadioService()).resolves.toBe(true);
  });

  it('older Android and iOS need no check', async () => {
    const check = onAndroid(33, false);
    await expect(mayStartRadioService()).resolves.toBe(true);
    asPhone('ios');
    await expect(mayStartRadioService()).resolves.toBe(true);
    expect(check).not.toHaveBeenCalled();
  });
});

describe('bluetoothAccess (never asks)', () => {
  it('iOS reads CBManager.authorization without starting Bluetooth', async () => {
    asPhone('ios');
    iosAuthorization.mockReturnValue('notDetermined');
    await expect(bluetoothAccess()).resolves.toBe('ask');
    iosAuthorization.mockReturnValue('denied');
    await expect(bluetoothAccess()).resolves.toBe('denied');
    iosAuthorization.mockReturnValue('granted');
    await expect(bluetoothAccess()).resolves.toBe('granted');
    expect(fakeBle.calls).not.toContain('start');
  });

  it('iOS without the module: a running Bluetooth that reads Unauthorized is denied', async () => {
    asPhone('ios');
    await expect(bluetoothAccess()).resolves.toBe('granted');
    expect(fakeBle.calls).not.toContain('start');
    await ensureBleStarted();
    fakeBle.state = 'unauthorized';
    await expect(bluetoothAccess()).resolves.toBe('denied');
  });

  it('Android: Nearby devices not allowed (never asked, or reset) is ask, as iOS not determined', async () => {
    asPhone('android', 34);
    const check = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    await expect(bluetoothAccess()).resolves.toBe('ask');
    check.mockResolvedValue(true);
    await expect(bluetoothAccess()).resolves.toBe('granted');
  });
});

describe('ensureBluetoothPermission (Android, the system prompt)', () => {
  const { DENIED, GRANTED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
  const { askTitle, deniedTitle } = BLUETOOTH_PERMISSION_COPY;
  type Answers = Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>;
  // Refused once, Android asks again next time: Settings only once it won't (Don't ask again).
  it.each([
    [GRANTED, 'granted', [askTitle]],
    [DENIED, 'denied', [askTitle]],
    [NEVER_ASK_AGAIN, 'denied', [askTitle, deniedTitle]],
  ] as const)('explains, then Android’s prompt: %s is %s', async (answer, readiness, titles) => {
    asPhone('android', 34);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined).mockClear();
    const alerts = answerAlerts((title) =>
      title === askTitle ? PERMISSION_BUTTONS.continue : PERMISSION_BUTTONS.openSettings,
    );
    const answers = Object.fromEntries(names(34).map((p) => [p, answer]));
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue(answers as Answers);
    await expect(ensureBluetoothPermission()).resolves.toBe(readiness);
    expect(alerts.mock.calls.map((c) => c[0])).toEqual(titles);
    expect(settings).toHaveBeenCalledTimes(titles.length - 1);
  });
});

describe('ensureBluetoothPermission (Android, the Location switch)', () => {
  beforeEach(() => {
    answerAlerts(PERMISSION_BUTTONS.continue);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    jest.mocked(isLocationEnabled).mockReturnValue(false);
  });

  it('Android 8 to 11: Location off means no radio can be found', async () => {
    asPhone('android', 30);
    await expect(ensureBluetoothPermission()).resolves.toBe('locationOff');
    jest.mocked(isLocationEnabled).mockReturnValue(true);
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
  });

  it('Android 12+ does not need it', async () => {
    asPhone('android', 31);
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
  });
});

describe('ensureBluetoothPermission (iOS)', () => {
  it('explains, then starts Bluetooth (the iOS prompt), and reports ready', async () => {
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    expect(Platform.OS).toBe('ios');

    await expect(ensureBluetoothPermission()).resolves.toBe('granted');

    expect(alerts).toHaveBeenCalledTimes(1);
    expect(fakeBle.calls).toContain('start');
  });

  it('does not start Bluetooth (and so no iOS prompt) after "Not now"', async () => {
    answerAlerts(PERMISSION_BUTTONS.notNow);
    await expect(ensureBluetoothPermission()).resolves.toBe('denied');
    expect(fakeBle.calls).not.toContain('start');
  });

  it('reports a refusal and offers Settings', async () => {
    const alerts = answerAlerts((title) =>
      title === BLUETOOTH_PERMISSION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.notNow,
    );
    fakeBle.state = 'unauthorized';
    await expect(ensureBluetoothPermission()).resolves.toBe('denied');
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([
      BLUETOOTH_PERMISSION_COPY.askTitle,
      BLUETOOTH_PERMISSION_COPY.deniedTitle,
    ]);
  });

  it('reports when Bluetooth is switched off, and explains only once per session', async () => {
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await ensureBluetoothPermission();
    fakeBle.state = 'off';
    await expect(ensureBluetoothPermission()).resolves.toBe('bluetoothOff');
    expect(alerts).toHaveBeenCalledTimes(1);
  });
});

describe('ensureBluetoothPermission (iOS, the prompt still up)', () => {
  // Starting Bluetooth shows the iOS prompt; until it is answered iOS has not decided
  // (CBManager.authorization notDetermined, Bluetooth's state Unknown). That is no answer.
  const continueThenNotNow = () =>
    answerAlerts((title) =>
      title === BLUETOOTH_PERMISSION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.notNow,
    );

  it.each([
    ['refuses', 'denied', 'unauthorized', 'denied'],
    ['allows', 'granted', 'on', 'granted'],
  ] as const)('reads the authorization once the hunter %s', async (_n, decided, state, outcome) => {
    const alerts = continueThenNotNow();
    iosAuthorization.mockReturnValue('notDetermined');
    fakeBle.state = 'unknown';
    const asked = ensureBluetoothPermission();
    await flushPromises();
    expect(fakeBle.calls).toContain('start');

    iosAuthorization.mockReturnValue(decided);
    fakeBle.setBluetoothState(state);
    await expect(asked).resolves.toBe(outcome);
    expect(alerts).toHaveBeenCalledTimes(outcome === 'denied' ? 2 : 1);
  });

  it('without the module: Unknown is no answer; Unauthorized after it is a refusal', async () => {
    continueThenNotNow();
    fakeBle.state = 'unknown';
    const asked = ensureBluetoothPermission();
    await flushPromises();
    fakeBle.setBluetoothState('unauthorized');
    await expect(asked).resolves.toBe('denied');
  });

  it('a Bluetooth state that cannot be read is taken as answered, then read again', async () => {
    continueThenNotNow();
    fakeBle.failNext.checkState = 'checkState failed';
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
  });
});

describe('ensureBluetoothPermission (iOS, a new app session)', () => {
  it('skips the explanation when iOS says Bluetooth is allowed, before it has started', async () => {
    iosAuthorization.mockReturnValue('granted');
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
    expect(alerts).not.toHaveBeenCalled();
  });

  it('skips the explanation when Bluetooth is already running and allowed', async () => {
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    // The radio link started Bluetooth (a paired radio reconnecting) before Find radios.
    await ensureBleStarted();
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
    expect(alerts).not.toHaveBeenCalled();
  });

  it('still explains when Bluetooth has not started (starting it shows the iOS prompt)', async () => {
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureBluetoothPermission()).resolves.toBe('granted');
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([BLUETOOTH_PERMISSION_COPY.askTitle]);
  });

  it('explains again when running Bluetooth reads Unauthorized', async () => {
    const alerts = answerAlerts((title) =>
      title === BLUETOOTH_PERMISSION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.notNow,
    );
    await ensureBleStarted();
    fakeBle.state = 'unauthorized';
    await expect(ensureBluetoothPermission()).resolves.toBe('denied');
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([
      BLUETOOTH_PERMISSION_COPY.askTitle,
      BLUETOOTH_PERMISSION_COPY.deniedTitle,
    ]);
  });
});

describe('Bluetooth permission words per phone', () => {
  it('uses the iPhone words on iOS', () => {
    expect(Platform.OS).toBe('ios');
    expect(BLUETOOTH_PERMISSION_COPY).toBe(BLUETOOTH_PERMISSION_COPY_BY_OS.ios);
  });

  it('never shows Android words on an iPhone', () => {
    const ios = Object.values(BLUETOOTH_PERMISSION_COPY_BY_OS.ios).join(' ');
    expect(ios).not.toMatch(/Android|Nearby devices/);
  });

  it('matches the written words for each phone', () => {
    expect(BLUETOOTH_PERMISSION_COPY_BY_OS).toMatchSnapshot();
  });
});
