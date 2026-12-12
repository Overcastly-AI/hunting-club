import { useState } from 'react';

/** Says what went wrong with a request, in the person's words; null when it is said elsewhere. */
type Problem = (error: unknown) => string | null;

/**
 * One request a button starts (BusyButton's `busy`): busy while it runs, and its failure in words
 * until the next try. `run` clears the last failure, waits on `task` (which does what follows a
 * success: update the page, toast, close), and on a throw keeps `problem(error)`. `dismiss`
 * closes a dialog and forgets its failure, but not while the request is on its way (its answer
 * closes the dialog).
 */
export function useBusyAction() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const run = async (task: () => Promise<void>, problem: Problem) => {
    setBusy(true);
    setFailed(null);
    try {
      await task();
    } catch (error) {
      setFailed(problem(error));
    } finally {
      setBusy(false);
    }
  };
  const dismiss = (close: () => void) => {
    if (busy) return;
    setFailed(null);
    close();
  };
  return { busy, failed, setFailed, run, dismiss };
}
