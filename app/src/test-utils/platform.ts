import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Runs the rest of the test as this phone: iOS, or Android at an API level (31 is Android 12,
 * 34 is Android 14). Undone by jest.restoreAllMocks.
 */
export function asPhone(os: 'ios' | 'android', apiLevel = 34): void {
  jest.replaceProperty(Platform, 'OS', os);
  if (os === 'android') jest.spyOn(Platform, 'Version', 'get').mockReturnValue(apiLevel);
}

/** asPhone, with the Android runtime permissions the app checks (Bluetooth, location) granted. */
export function asPhoneGranted(os: 'ios' | 'android', apiLevel = 34): void {
  asPhone(os, apiLevel);
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
}
