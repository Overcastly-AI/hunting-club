/**
 * One run at a time (the club sync, the map-pack downloads). A call while a run is on the way
 * waits for one more run after it, shared by every call made meanwhile: whatever the caller saved
 * before calling (a map edit, a new policy) is in a run that started after it. Never two runs at
 * once, never more than one waiting. The waiting run does the work of the latest call.
 */
export function singleFlight<T>(): (work: () => Promise<T>) => Promise<T> {
  let running = false;
  let latest: () => Promise<T>;
  /** The run waiting for the one on the way, and how to start it. */
  let next: { promise: Promise<T>; start: () => void } | null = null;

  const start = (): Promise<T> => {
    running = true;
    // A work that throws at once fails its run like one that rejects.
    return new Promise<T>((resolve) => resolve(latest())).finally(() => {
      running = false;
      const waiting = next;
      next = null;
      // Started here, before anyone awaiting this run resumes: never two at once.
      waiting?.start();
    });
  };

  return (work) => {
    latest = work;
    if (!running) return start();
    if (!next) {
      let begin!: () => void;
      const promise = new Promise<T>((resolve) => {
        begin = () => resolve(start());
      });
      next = { promise, start: begin };
    }
    return next.promise;
  };
}
