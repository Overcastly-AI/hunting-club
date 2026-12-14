import { Linking, Platform } from 'react-native';

import type { RadioLinkState } from '../radio/radioLink';
import { PERMISSION_BUTTONS } from './askPermission';
import type { NotificationAccess } from './notifications';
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
 * the app's return once it is allowed), or not allowed while the phone may still ask: iOS not
 * asked yet, Android not allowed (`allowBluetooth`: the app explains, asks, then links; Android
 * offers Settings only if it won't ask). Null while the link isn't waiting on the permission.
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

/**
 * Alerts that can't reach a locked phone: notifications refused (Open Settings), not asked yet, or
 * iOS "Deliver Quietly" (`allowAlerts`: the app explains, then asks for full alerts). Null when
 * fully allowed, or before the phone has said.
 */
export function alertsWarning(
  access: NotificationAccess | null,
  allowAlerts: () => void,
): PhoneWarning | null {
  if (access === null || access === 'allowed') return null;
  const words = PERMISSION_FIXES.alerts;
  return {
    id: 'alerts',
    title: words.title,
    detail: words[access],
    action:
      access === 'denied'
        ? { label: PERMISSION_BUTTONS.openSettings, run: openAppSettings }
        : { label: words.allow, run: allowAlerts },
  };
}

/**
 * Android battery optimisation still on while a radio is paired: Android can close the app with
 * the screen off, and the link with it. `allowBackground`: the app explains, then Android's own
 * dialog. Null otherwise (iOS has no such switch).
 */
export function batteryWarning(
  battery: 'exempt' | 'optimised' | null,
  radioPaired: boolean,
  allowBackground: () => void,
): PhoneWarning | null {
  if (battery !== 'optimised' || !radioPaired) return null;
  const words = PERMISSION_FIXES.battery;
  return {
    id: 'battery',
    title: words.warningTitle,
    detail: words.warning,
    action: { label: words.allow, run: allowBackground },
  };
}
