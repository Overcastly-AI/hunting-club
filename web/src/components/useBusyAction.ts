import { useState } from 'react';

/**
 * Says what went wrong with a request: in the person's words by default, or as the caller shows
 * it (a block in place of the form, an error code, a field each); null when it is said elsewhere.
 */
type Problem<Failure> = (error: unknown) => Failure | null;

/**
 * One request a button starts (BusyButton's `busy`): busy while it runs, and its failure until
 * the next try. `run` clears the last failure, waits on `task` (which does what follows a success:
 * update the page, toast, close), and on a throw keeps `problem(error)`. With `staysBusy`, a
 * success leaves the button busy, as what it is on goes away (a redirect, a save that closes the
 * editor). `dismiss` closes a dialog and forgets its failure, but not while the request is on its
 * way (its answer closes the dialog).
 */
export function useBusyAction<Failure = string>() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
  const run = async (
    task: () => Promise<void>,
    problem: Problem<Failure>,
    options?: { staysBusy?: boolean },
  ) => {
    setBusy(true);
    setFailed(null);
    try {
      await task();
    } catch (error) {
      setFailed(problem(error));
      setBusy(false);
      return;
    }
    if (!options?.staysBusy) setBusy(false);
  };
  const dismiss = (close: () => void) => {
    if (busy) return;
    setFailed(null);
    close();
  };
  return { busy, failed, setFailed, run, dismiss };
}
