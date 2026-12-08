import { Linking, Platform } from 'react-native';

import type { RadioLinkState } from '../radio/RadioController';
import { PERMISSION_BUTTONS } from './askPermission';
import { PERMISSION_FIXES } from './reasons';

/**
 * A permission or phone setting that stops texts or alerts reaching the hunter, in words, with the
 * one action that puts it right. Shown on the map's status card (MapPill) and beside the radio.
 */
export type PhoneWarning = {
  id: 'bluetooth' | 'alerts' | 'battery';
  title: string;
  detail: string;
  action: { label: string; run: () => void };
};

/** Opens the app's own page in the phone's Settings. */
export const openAppSettings = () => void Linking.openSettings().catch(() => undefined);

/**
 * The radio link waiting on Bluetooth: refused (Open Settings; the link comes back by itself on
 * the app's return once it is allowed), or, on iOS, not asked yet on this phone (`allowBluetooth`:
 * the app explains, asks, then links). Null while the link isn't waiting on the permission.
 */
export function bluetoothWarning(
  link: RadioLinkState,
  allowBluetooth: () => Promise<void>,
): PhoneWarning | null {
  if (link === 'permissionDenied') {
    return {
      id: 'bluetooth',
      title: PERMISSION_FIXES.bluetooth.deniedTitle,
      detail: PERMISSION_FIXES.bluetooth.deniedBody[Platform.OS === 'android' ? 'android' : 'ios'],
      action: { label: PERMISSION_BUTTONS.openSettings, run: openAppSettings },
    };
  }
  if (link === 'permissionNeeded') {
    return {
      id: 'bluetooth',
      title: PERMISSION_FIXES.bluetooth.neededTitle,
      detail: PERMISSION_FIXES.bluetooth.needed,
      action: {
        label: PERMISSION_FIXES.bluetooth.allow,
        run: () => void allowBluetooth().catch(() => undefined),
      },
    };
  }
  return null;
}
