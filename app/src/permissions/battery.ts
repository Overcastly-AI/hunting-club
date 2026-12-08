import { Platform } from 'react-native';

import {
  isIgnoringBatteryOptimizations,
  requestIgnoreBatteryOptimizations,
} from '../../modules/phone-settings';
import { appAway, type AwayState } from '../notifications/away';
import { askPermission, type PermissionCopy } from './askPermission';
import { PERMISSION_FIXES } from './reasons';

const WORDS = PERMISSION_FIXES.battery;

/** The battery explanation, and the Settings words after a refusal (askPermission's flow). */
export const BATTERY_PERMISSION_COPY: PermissionCopy = {
  askTitle: WORDS.askTitle,
  askBody: WORDS.why,
  deniedTitle: WORDS.deniedTitle,
  deniedBody: WORDS.deniedBody,
};

/**
 * Android: whether battery optimisation is off for the app (`exempt`) or can still close it with
 * the screen off (`optimised`). Null on iOS (no such switch: the Bluetooth background mode keeps
 * the link) or without the phone-settings module. Never asks.
 */
export function batteryOptimisation(): 'exempt' | 'optimised' | null {
  if (Platform.OS !== 'android') return null;
  const exempt = isIgnoringBatteryOptimizations();
  return exempt === null ? null : exempt ? 'exempt' : 'optimised';
}

/** How long to wait for the hunter to answer Android's dialog before reading the answer. */
export const BATTERY_DIALOG_WAIT_MS = 30_000;

/** Resolves when the app is back on screen after Android's dialog, or after `ms`. */
function backOnScreen(away: AwayState, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      off();
      resolve();
    };
    const timer = setTimeout(done, ms);
    const off = away.onChange((isAway) => {
      if (!isAway) done();
    });
  });
}

/**
 * Explains why, then shows Android's standard dialog to leave Hunt Club out of battery
 * optimisation (ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS), and on a refusal offers Settings.
 * Resolves true once exempt. On iOS (nothing to ask) it resolves true at once.
 */
export function ensureBatteryExemption(
  away: AwayState = appAway,
  waitMs = BATTERY_DIALOG_WAIT_MS,
): Promise<boolean> {
  if (batteryOptimisation() !== 'optimised') return Promise.resolve(true);
  return askPermission({
    copy: BATTERY_PERMISSION_COPY,
    request: async () => {
      const returned = backOnScreen(away, waitMs);
      if (!requestIgnoreBatteryOptimizations()) return false;
      await returned;
      return batteryOptimisation() === 'exempt';
    },
  });
}
