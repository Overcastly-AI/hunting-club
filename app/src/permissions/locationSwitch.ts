import { Linking, Platform } from 'react-native';

import { isLocationEnabled } from '../../modules/phone-settings';

/**
 * Android: the phone's Location switch is off, so no app gets a GPS fix and Android 8 to 11 find
 * no Bluetooth radio, whatever the app's permissions. False where it can't be read, and on iOS,
 * where Location Services off reads as location not allowed (its own "Location is off").
 */
export function locationSwitchOff(): boolean {
  return Platform.OS === 'android' && isLocationEnabled() === false;
}

const ANDROID_LOCATION_SETTINGS = 'android.settings.LOCATION_SOURCE_SETTINGS';

/** The phone's Location switch in Settings (Android); the app's own page if that won't open. */
export function openLocationSettings(): void {
  Linking.sendIntent(ANDROID_LOCATION_SETTINGS).catch(() => Linking.openSettings());
}
