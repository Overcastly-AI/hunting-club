/**
 * The native Android foreground service (modules/radio-service), scripted by tests: `refuse`
 * makes Android refuse the next starts (a start from the background); `refuseLater` stops it as
 * the service does when Android refuses startForeground after start. Records the HeadlessJS task
 * key each start hands the service.
 */
export function fakeForegroundService() {
  const service = {
    running: false,
    refuse: false,
    starts: 0,
    taskKeys: [] as (string | undefined)[],
    start(taskKey?: string) {
      service.starts += 1;
      service.taskKeys.push(taskKey);
      if (service.refuse) return false;
      service.running = true;
      return true;
    },
    isRunning() {
      return service.running;
    },
    stop() {
      service.running = false;
    },
    refuseLater() {
      service.running = false;
    },
  };
  return service;
}
