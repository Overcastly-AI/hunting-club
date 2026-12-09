/**
 * Makes async tasks take turns: each task starts once the one before it has finished (resolved or
 * rejected), so a read-modify-write never interleaves with another. Each caller still gets its own
 * task's result or error.
 *
 * A task must never run another task through the same turns: it would wait for itself.
 */
export type TakeTurns = <T>(task: () => Promise<T>) => Promise<T>;

export function takeTurns(): TakeTurns {
  let turn: Promise<unknown> = Promise.resolve();
  return (task) => {
    const mine = turn.then(task);
    // The next one waits for this one whatever its outcome.
    turn = mine.catch(() => undefined);
    return mine;
  };
}
