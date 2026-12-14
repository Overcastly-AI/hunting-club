import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import BleManager, { BleState } from 'react-native-ble-manager';

import { bluetoothAuthorization } from '../../modules/phone-settings';
import { bleRunning, ensureBleStarted } from '../radio/bleManager';
import { askPermission, type PermissionCopy, type SystemAnswer } from './askPermission';
import { locationSwitchOff } from './locationSwitch';
import { PERMISSION_FIXES, PERMISSION_REASONS } from './reasons';

/**
 * The one place the app asks for Bluetooth (to pair and talk to the radio).
 *
 * - Android 12+ (API 31+): Nearby devices (BLUETOOTH_SCAN, declared
 *   neverForLocation, and BLUETOOTH_CONNECT).
 * - Android 11 and older: fine location, which old Android needs for any
 *   Bluetooth scan.
 * - Android 13+: notifications, for the "Radio link on" notice.
 *   Optional: the link works without it.
 * - iOS: iOS shows its prompt (NSBluetoothAlwaysUsageDescription in
 *   app.config.ts) the first time Bluetooth starts; afterwards only Settings
 *   can change it.
 */
// What every phone hears first: why the app wants Bluetooth (the iOS prompt's words too).
const WHY_BLUETOOTH = PERMISSION_REASONS.bluetooth;
const TITLES = {
  askTitle: 'Connect to your radio?',
  deniedTitle: PERMISSION_FIXES.bluetooth.deniedTitle,
} as const;

/** The Bluetooth explain and refusal words, written for each phone's own Settings. */
export const BLUETOOTH_PERMISSION_COPY_BY_OS: Record<'ios' | 'android', PermissionCopy> = {
  ios: {
    ...TITLES,
    askBody: WHY_BLUETOOTH,
    deniedBody: PERMISSION_FIXES.bluetooth.deniedBody.ios,
  },
  android: {
    ...TITLES,
    askBody: `${WHY_BLUETOOTH} Your phone may call this “Nearby devices”; older phones ask for location instead.`,
    deniedBody: PERMISSION_FIXES.bluetooth.deniedBody.android,
  },
};

/** This phone's Bluetooth words. */
export const BLUETOOTH_PERMISSION_COPY: PermissionCopy =
  BLUETOOTH_PERMISSION_COPY_BY_OS[Platform.OS === 'android' ? 'android' : 'ios'];

/** `locationOff`: Android 11 and older, whose Bluetooth search needs the Location switch on. */
export type BluetoothReadiness = 'granted' | 'denied' | 'bluetoothOff' | 'locationOff';

/** Android API level where BLUETOOTH_SCAN / BLUETOOTH_CONNECT replaced location. */
const ANDROID_NEARBY_DEVICES_API = 31;
const ANDROID_NOTIFICATIONS_API = 33;
/** Android 14: a connectedDevice foreground service needs BLUETOOTH_CONNECT before it starts. */
const ANDROID_CONNECTED_DEVICE_SERVICE_NEEDS_CONNECT_API = 34;

type AndroidRequest = { permission: Permission; required: boolean };

export function androidBluetoothPermissions(apiLevel: number): AndroidRequest[] {
  const P = PermissionsAndroid.PERMISSIONS;
  const requests: AndroidRequest[] =
    apiLevel >= ANDROID_NEARBY_DEVICES_API
      ? [
          { permission: P.BLUETOOTH_SCAN, required: true },
          { permission: P.BLUETOOTH_CONNECT, required: true },
        ]
      : [{ permission: P.ACCESS_FINE_LOCATION, required: true }];
  if (apiLevel >= ANDROID_NOTIFICATIONS_API) {
    requests.push({ permission: P.POST_NOTIFICATIONS, required: false });
  }
  return requests;
}

const androidApiLevel = () => Number(Platform.Version);

async function androidGranted(): Promise<boolean> {
  for (const { permission, required } of androidBluetoothPermissions(androidApiLevel())) {
    if (required && !(await PermissionsAndroid.check(permission))) return false;
  }
  return true;
}

/**
 * Android's prompt(s). A required one refused with "Don't ask again" (or refused twice, or by
 * policy) is refused for good: only Settings changes it. Refused only this time: Android asks again
 * next time, so the app does not send the hunter to Settings.
 */
async function androidRequest(): Promise<SystemAnswer> {
  const requests = androidBluetoothPermissions(androidApiLevel());
  const results = await PermissionsAndroid.requestMultiple(requests.map((r) => r.permission));
  const required = requests.filter((r) => r.required).map((r) => results[r.permission]);
  const { GRANTED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
  if (required.every((result) => result === GRANTED)) return true;
  return required.includes(NEVER_ASK_AGAIN) ? false : 'askAgain';
}

/**
 * Whether Android would take a start of the radio link's foreground service (type
 * connectedDevice) now. Android 14+ throws a SecurityException at the start unless Nearby devices
 * (BLUETOOTH_CONNECT) is allowed, so it is checked first. Never asks. True elsewhere (iOS has no
 * service; older Android needs nothing).
 */
export async function mayStartRadioService(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (androidApiLevel() < ANDROID_CONNECTED_DEVICE_SERVICE_NEEDS_CONNECT_API) return true;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  } catch {
    return false;
  }
}

/**
 * iOS: already allowed when CBManager.authorization says so (read without asking), or, without
 * the phone-settings module, when Bluetooth is running and reads on or off (not Unauthorized, nor
 * Unknown before iOS has decided). Bluetooth is never started just to check: starting it is
 * what shows the iOS prompt, which must come after the explanation.
 */
async function iosGranted(): Promise<boolean> {
  const authorization = bluetoothAuthorization();
  if (authorization) return authorization === 'granted';
  if (!bleRunning()) return false;
  const state = await BleManager.checkState();
  return state === BleState.On || state === BleState.Off;
}

/**
 * Starting Bluetooth shows the iOS prompt the first time. While it is up iOS has not decided
 * (CBManager.authorization notDetermined, Bluetooth's state Unknown), which is no answer: the
 * answer is read as iosGranted reads it, once iOS has one.
 */
async function iosRequest(): Promise<boolean> {
  await ensureBleStarted();
  await iosAnswered();
  return iosGranted();
}

/**
 * Whether iOS has yet to decide about Bluetooth for the app (its prompt is up): the authorization
 * says not determined, or cannot be read, and Bluetooth's state is still Unknown.
 */
async function iosUndecided(): Promise<boolean> {
  const authorization = bluetoothAuthorization();
  if (authorization && authorization !== 'notDetermined') return false;
  return (await BleManager.checkState()) === BleState.Unknown;
}

/**
 * Settles once iOS has answered its Bluetooth prompt (at once if it already had): the answer
 * comes as a Bluetooth state update. A state that cannot be read counts as answered.
 */
function iosAnswered(): Promise<void> {
  return new Promise((resolve) => {
    const answered = () => {
      update.remove();
      resolve();
    };
    const check = () =>
      iosUndecided().then((undecided) => {
        if (!undecided) answered();
      }, answered);
    const update = BleManager.onDidUpdateState(() => void check());
    void check();
  });
}

/**
 * Whether the app may use Bluetooth now, found without ever asking: `ask` when the phone may still
 * show its prompt (the app explains first, then asks), `denied` when iOS says it was refused or
 * taken back in Settings (only Settings changes it). Android can't say, without asking, whether
 * Nearby devices (Android 12+) or location (older) was never asked, reset by Android for an
 * unused app, or refused for good, so not allowed there is `ask`, as iOS's not determined: the
 * ask shows Android's prompt, and offers Settings only when Android won't (androidRequest).
 */
export type BluetoothAccess = 'granted' | 'denied' | 'ask';

export async function bluetoothAccess(): Promise<BluetoothAccess> {
  if (Platform.OS === 'android') return (await androidGranted()) ? 'granted' : 'ask';
  const authorization = bluetoothAuthorization();
  if (authorization === 'notDetermined') return 'ask';
  if (authorization) return authorization === 'granted' ? 'granted' : 'denied';
  // Without the module only a running Bluetooth can tell, and starting it would ask: carry on.
  if (!bleRunning()) return 'granted';
  return (await BleManager.checkState()) === BleState.Unauthorized ? 'denied' : 'granted';
}

let grantedThisSession = false;

/**
 * Explains why, asks the system, offers Settings on refusal, then checks
 * Bluetooth itself is switched on.
 */
export async function ensureBluetoothPermission(): Promise<BluetoothReadiness> {
  if (!grantedThisSession) {
    const granted = await askPermission({
      copy: BLUETOOTH_PERMISSION_COPY,
      isGranted: Platform.OS === 'android' ? androidGranted : iosGranted,
      request: Platform.OS === 'android' ? androidRequest : iosRequest,
    });
    if (!granted) return 'denied';
    grantedThisSession = true;
  }
  await ensureBleStarted();
  if ((await BleManager.checkState()) === BleState.Off) return 'bluetoothOff';
  return searchNeedsLocationSwitch() ? 'locationOff' : 'granted';
}

/**
 * Android 8 to 11 (before Nearby devices) only report Bluetooth radios in a search while the
 * phone's Location switch is on, whatever the permission. True when that switch is off there.
 * Linking to a remembered radio needs no search, so only finding radios checks it.
 */
export function searchNeedsLocationSwitch(): boolean {
  return androidApiLevel() < ANDROID_NEARBY_DEVICES_API && locationSwitchOff();
}

/** For tests only. */
export function resetBluetoothPermissionForTests(): void {
  grantedThisSession = false;
}
