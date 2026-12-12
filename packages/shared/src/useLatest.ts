// The latest-value ref, shared by the app and the web admin (React only, so it is a subpath of
// its own: `@huntclub/shared/useLatest`; Lambdas never load React).
import { useRef, type RefObject } from 'react';

/**
 * A ref that always holds `value` as of the latest render, for what is set up once (a timer, a
 * listener, a pan responder, an effect that must not rerun when a callback changes) and reads
 * the props or callbacks as they are when it fires. The ref is the same object on every render.
 * It is written during render, so effects and handlers of that render already see the new value.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  latest.current = value;
  return latest;
}
