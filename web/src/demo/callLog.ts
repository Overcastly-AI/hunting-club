// Dev-only: the demo's club service, counted. Each call is one request in production (the
// client's methods are its routes), so the job tests read the log to hold a walk through the
// admin to its request budget (job X04).
import type { ClubApiClient } from '@huntclub/shared';
import { DEMO_CALL_LOG } from '../kit/routes';

/** `client`, with every call's name added to `window[DEMO_CALL_LOG]` as it is made (globalThis: the kit server reads the demo in Node too). */
export function logCalls(client: ClubApiClient): ClubApiClient {
  const log: string[] = [];
  Object.assign(globalThis, { [DEMO_CALL_LOG]: log });
  return new Proxy(client, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== 'function' || typeof key !== 'string') return value;
      return (...args: unknown[]): unknown => {
        log.push(key);
        return Reflect.apply(value, target, args);
      };
    },
  });
}
