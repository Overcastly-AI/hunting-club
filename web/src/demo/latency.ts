// Dev-only: how fast the demo's club service answers (demoServices.ts): never (`loading`), late
// on every call (`slow`), or at once.
import type { ClubApi } from '../api/types';
import type { DemoScenario } from './demoScenarios';

/** The club service never answering: every page stays in its loading state (`loading`). */
function neverAnswers(api: ClubApi): ClubApi {
  return new Proxy(api, { get: () => () => new Promise(() => undefined) });
}

/** How long the club service takes to answer each call on a slow network (`slow`), ms. */
export const SLOW_ANSWER_MS = 1500;

/**
 * The club service on a slow network (`slow`): every call answers, SLOW_ANSWER_MS late, so each
 * page shows its placeholder first and then lands in its place (job X03).
 */
function answersSlowly(api: ClubApi): ClubApi {
  return new Proxy(api, {
    get: (target, key, receiver) => {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const answer: unknown = value.apply(target, args);
        if (!(answer instanceof Promise)) return answer;
        // Settled late either way: a refusal is handled at once, then passed on late.
        const late = () => new Promise((resolve) => setTimeout(resolve, SLOW_ANSWER_MS));
        return answer.then(
          (result: unknown) => late().then(() => result),
          (error: unknown) =>
            late().then(() => {
              throw error;
            }),
        );
      };
    },
  });
}

/** The club service as the scenario has it: never answering, slow, or at once. */
export function served(scenario: DemoScenario, api: ClubApi): ClubApi {
  if (scenario === 'loading') return neverAnswers(api);
  return scenario === 'slow' ? answersSlowly(api) : api;
}
