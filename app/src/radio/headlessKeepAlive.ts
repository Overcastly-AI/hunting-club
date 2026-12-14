import { AppRegistry } from 'react-native';

import type { ForegroundService } from './backgroundLink';

/** The HeadlessJS task the Android service keeps open; handed to it on every start. */
export const RADIO_LINK_TASK = 'RadioLinkKeepAlive';

/** The native service, given the name of the task to keep open while it runs. */
export type TaskForegroundService = {
  start(taskKey: string): boolean;
  isRunning(): boolean;
  stop(): void;
};

type HeadlessTaskRegistry = Pick<typeof AppRegistry, 'registerHeadlessTask'>;

/**
 * Keeps JavaScript timers running with the screen off (Android). React Native's timer manager
 * (JavaTimerManager) stops firing setTimeout and setInterval once the activity pauses, unless a
 * HeadlessJS task is running, and the foreground service alone only keeps the process alive. So
 * the send queue's pacing, retries, receipts, overdue checks, location sharing and the link's own
 * reconnect backoff would all stall in a locked pocket, while iOS keeps running them.
 *
 * Registers one task (call once, at app start) that stays open until the service stops: the
 * service starts it after startForeground succeeds (with no timeout) and finishes it in
 * onDestroy; `stop` ends it here too. A newer task ends the one before it, so a service Android
 * stopped by itself leaves nothing open.
 */
export function withHeadlessKeepAlive(
  service: TaskForegroundService,
  registry: HeadlessTaskRegistry = AppRegistry,
): ForegroundService {
  let finishTask: (() => void) | undefined;
  const endTask = () => {
    finishTask?.();
    finishTask = undefined;
  };
  registry.registerHeadlessTask(RADIO_LINK_TASK, () => () => {
    endTask();
    return new Promise<void>((resolve) => {
      finishTask = resolve;
    });
  });
  return {
    start: () => service.start(RADIO_LINK_TASK),
    isRunning: () => service.isRunning(),
    stop() {
      service.stop();
      endTask();
    },
  };
}
