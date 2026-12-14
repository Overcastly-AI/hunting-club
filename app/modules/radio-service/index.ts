import { requireOptionalNativeModule } from 'expo';

/**
 * Android foreground service (type connectedDevice) that keeps the radio link
 * alive in the background. iOS needs no service: the `bluetooth-central`
 * background mode wakes the app on radio notifications, so this module only
 * exists on Android and every call is a no-op elsewhere.
 */
type RadioServiceNative = {
  start(title: string, body: string, channelName: string, taskKey: string): void;
  isRunning(): boolean;
  stop(): void;
};

const native = requireOptionalNativeModule<RadioServiceNative>('RadioService');

export type RadioServiceNotice = {
  /** Notification title, e.g. "Connected to your radio". */
  title: string;
  body: string;
  /** Name of the Android notification channel shown in system settings. */
  channelName: string;
};

/** True where a native service is needed and available (Android dev builds). */
export const hasRadioService = native !== null;

/**
 * Starts the service, or updates its notification if it is already running. `taskKey` names the
 * HeadlessJS task the service keeps open while it runs (src/radio/headlessKeepAlive.ts).
 * Returns false if Android refused (a start from the background on Android 12+, or
 * Android 14+ without Nearby devices); the link still works while the app is open,
 * and src/radio/backgroundLink.ts tries again when the app is back on screen.
 */
export function startRadioService(notice: RadioServiceNotice, taskKey: string): boolean {
  if (!native) return false;
  try {
    native.start(notice.title, notice.body, notice.channelName, taskKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * False once Android refused the service after `start` returned true (the refusal reaches the
 * service a moment later; it stops itself instead of crashing the app).
 */
export function isRadioServiceRunning(): boolean {
  try {
    return native?.isRunning() ?? false;
  } catch {
    return false;
  }
}

export function stopRadioService(): void {
  try {
    native?.stop();
  } catch {
    // Already stopped.
  }
}
