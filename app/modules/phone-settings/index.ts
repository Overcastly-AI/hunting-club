import { requireOptionalNativeModule } from 'expo';

/**
 * Phone settings the radio link, the radio search and the check-in pin depend on, read without
 * ever asking (no system prompt), plus the two standard requests to change one, and keeping the
 * database off iOS backups. An in-repo Expo
 * module like radio-service: no library reads these. Each call returns null where the module is
 * missing (Jest, a build without it) or where it does not apply to the platform, and the caller
 * falls back to what it did before.
 */
export type NativePermission = 'granted' | 'denied' | 'notDetermined';
export type LocationAccuracy = 'full' | 'reduced';

type PhoneSettingsNative = {
  // iOS
  bluetoothAuthorization?(): NativePermission;
  locationAuthorization?(): Promise<NativePermission>;
  locationAccuracy?(): Promise<LocationAccuracy>;
  requestFullAccuracy?(purposeKey: string): Promise<LocationAccuracy>;
  excludeFromBackup?(path: string): boolean;
  // Android
  isIgnoringBatteryOptimizations?(): boolean;
  requestIgnoreBatteryOptimizations?(): void;
  isLocationEnabled?(): boolean;
};

const native = requireOptionalNativeModule<PhoneSettingsNative>('PhoneSettings');

/** iOS: Bluetooth permission (CBManager.authorization), read before Bluetooth starts. */
export function bluetoothAuthorization(): NativePermission | null {
  return native?.bluetoothAuthorization?.() ?? null;
}

/** iOS: the location permission as it is now (a lapsed "Allow Once" is notDetermined). */
export async function locationAuthorization(): Promise<NativePermission | null> {
  return (await native?.locationAuthorization?.()) ?? null;
}

/** iOS: whether Precise Location is on for the app. */
export async function locationAccuracy(): Promise<LocationAccuracy | null> {
  return (await native?.locationAccuracy?.()) ?? null;
}

/**
 * iOS: the one-time prompt for precise location (until the app is next closed), worded by the
 * purpose key's string in Info.plist. Resolves with the accuracy afterwards.
 */
export async function requestFullAccuracy(purposeKey: string): Promise<LocationAccuracy | null> {
  return (await native?.requestFullAccuracy?.(purposeKey)) ?? null;
}

/**
 * iOS: keeps a file or folder out of iCloud and computer backups (isExcludedFromBackup). True once
 * set; false when iOS refused (it is tried again at the next start).
 */
export function excludeFromBackup(path: string): boolean | null {
  return native?.excludeFromBackup?.(path) ?? null;
}

/** Android: whether the app is left out of battery optimisation. */
export function isIgnoringBatteryOptimizations(): boolean | null {
  return native?.isIgnoringBatteryOptimizations?.() ?? null;
}

/** Android: the standard dialog asking to leave the app out of battery optimisation. */
export function requestIgnoreBatteryOptimizations(): boolean {
  if (!native?.requestIgnoreBatteryOptimizations) return false;
  try {
    native.requestIgnoreBatteryOptimizations();
    return true;
  } catch {
    return false;
  }
}

/** Android: whether the phone's Location switch is on. */
export function isLocationEnabled(): boolean | null {
  return native?.isLocationEnabled?.() ?? null;
}
