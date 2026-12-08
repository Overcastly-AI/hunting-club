import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import BleManager, { BleState } from 'react-native-ble-manager';

import { bleRunning, ensureBleStarted } from '../radio/bleManager';
import { askPermission, type PermissionCopy } from './askPermission';
import { PERMISSION_REASONS } from './reasons';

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
// What every phone hears first: why Hunt Club wants Bluetooth (the iOS prompt's words too).
const WHY_BLUETOOTH = PERMISSION_REASONS.bluetooth;
const TITLES = {
  askTitle: 'Connect to your radio?',
  deniedTitle: 'Bluetooth is off for Hunt Club',
} as const;

/** The Bluetooth explain and refusal words, written for each phone's own Settings. */
export const BLUETOOTH_PERMISSION_COPY_BY_OS: Record<'ios' | 'android', PermissionCopy> = {
  ios: {
    ...TITLES,
    askBody: WHY_BLUETOOTH,
    deniedBody: 'To pair your radio, turn on Bluetooth for Hunt Club in your iPhone’s Settings.',
  },
  android: {
    ...TITLES,
    askBody: `${WHY_BLUETOOTH} Your phone may call this “Nearby devices”; older phones ask for location instead.`,
    deniedBody:
      'To pair your radio, allow Nearby devices (on older phones, Location) for Hunt Club in your phone’s Settings.',
  },
};

/** This phone's Bluetooth words. */
export const BLUETOOTH_PERMISSION_COPY: PermissionCopy =
  BLUETOOTH_PERMISSION_COPY_BY_OS[Platform.OS === 'android' ? 'android' : 'ios'];

export type BluetoothReadiness = 'granted' | 'denied' | 'bluetoothOff';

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

async function androidRequest(): Promise<boolean> {
  const results = await PermissionsAndroid.requestMultiple(
    androidBluetoothPermissions(androidApiLevel()).map((r) => r.permission),
  );
  return androidBluetoothPermissions(androidApiLevel()).every(
    (r) => !r.required || results[r.permission] === PermissionsAndroid.RESULTS.GRANTED,
  );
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
 * iOS: already allowed when Bluetooth is running and reads on or off (not Unauthorized, nor
 * Unknown before iOS has decided). Bluetooth is never started just to check: starting it is
 * what shows the iOS prompt, which must come after the explanation.
 */
async function iosGranted(): Promise<boolean> {
  if (!bleRunning()) return false;
  const state = await BleManager.checkState();
  return state === BleState.On || state === BleState.Off;
}

/** Starting Bluetooth shows the iOS prompt the first time; Unauthorized means refused. */
async function iosRequest(): Promise<boolean> {
  await ensureBleStarted();
  return (await BleManager.checkState()) !== BleState.Unauthorized;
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
  return (await BleManager.checkState()) === BleState.Off ? 'bluetoothOff' : 'granted';
}

/** For tests only. */
export function resetBluetoothPermissionForTests(): void {
  grantedThisSession = false;
}
