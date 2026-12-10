import type { AwayState } from '../notifications/away';
import type { BackgroundLink } from './RadioController';

/**
 * The Android foreground service (modules/radio-service): start returns false when refused at
 * once; isRunning turns false when Android refuses it a moment later, in the service itself.
 */
export type ForegroundService = { start(): boolean; isRunning(): boolean; stop(): void };

export type KeptBackgroundLinkOptions = {
  service: ForegroundService;
  /**
   * Whether Android will take the start now (Android 14+: a connectedDevice service needs Nearby
   * devices, BLUETOOTH_CONNECT, first). A start it would refuse is never tried.
   */
  mayStart: () => Promise<boolean>;
  /** On screen or away: Android 12+ refuses a foreground-service start from the background. */
  away: AwayState;
};

/**
 * Keeps the radio link alive with the screen off (Android). The controller calls `start` as soon
 * as the app wants a link (launch with a remembered radio, pairing, a reconnect), while the app is
 * still on screen, rather than waiting for the link to come up: a link that first comes up in the
 * background could not start the service any more, and alerts would stop reaching a locked phone.
 * A start made away from the screen, or refused (at once or later by the service itself), is tried
 * again each time the app comes back to the screen, until `stop`. Meanwhile the link keeps working
 * while the app is on screen.
 */
export function keptBackgroundLink({
  service,
  mayStart,
  away,
}: KeptBackgroundLinkOptions): BackgroundLink {
  let wanted = false;
  let running = false;
  let offAway: (() => void) | null = null;

  const tryStart = async () => {
    // Android may have refused the service after start returned true: start it again.
    if (running && !service.isRunning()) running = false;
    if (!wanted || running || away.isAway()) return;
    const allowed = await mayStart().catch(() => false);
    // Still wanted, still on screen, and nobody started it meanwhile.
    if (!allowed || !wanted || running || away.isAway()) return;
    running = service.start();
  };

  return {
    start() {
      wanted = true;
      offAway ??= away.onChange((isAway) => {
        if (!isAway) void tryStart();
      });
      void tryStart();
    },
    stop() {
      wanted = false;
      offAway?.();
      offAway = null;
      running = false;
      service.stop();
    },
  };
}
