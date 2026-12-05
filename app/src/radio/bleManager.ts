import BleManager from 'react-native-ble-manager';

/**
 * iOS state-restoration key: lets iOS relaunch the app in the background and
 * hand back the radio connection (CBCentralManagerOptionRestoreIdentifierKey).
 * Ignored on Android.
 */
export const BLE_RESTORE_IDENTIFIER = 'huntclub-radio-link';

let started: Promise<void> | undefined;
let running = false;

/** Starts react-native-ble-manager once per app run. Safe to call often. */
export function ensureBleStarted(): Promise<void> {
  started ??= BleManager.start({
    restoreIdentifierKey: BLE_RESTORE_IDENTIFIER,
    showAlert: false,
  }).then(
    () => {
      running = true;
    },
    (error: unknown) => {
      started = undefined;
      throw error;
    },
  );
  return started;
}

/**
 * True once Bluetooth has started this app run. Only then can its state be read without
 * starting it (on iOS, starting it is what shows the system prompt).
 */
export function bleRunning(): boolean {
  return running;
}

/** For tests only. */
export function resetBleStartedForTests(): void {
  started = undefined;
  running = false;
}

/** Case-insensitive UUID match; platforms report UUIDs in different cases. */
export function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
