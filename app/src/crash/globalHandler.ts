import { recordError } from './errorLog';

let installed = false;

/**
 * Puts JavaScript errors that reach React Native's global handler (a throw in a timer, an event
 * listener or a promise callback) in the on-phone error log, then hands them on unchanged: to
 * Sentry when it is running (it installs its handler first), then to React Native's own, which
 * still closes the app on a fatal one. Install after starting crash reporting.
 */
export function installErrorLog(): void {
  if (installed) return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    recordError(error, { fatal: isFatal === true });
    previous(error, isFatal);
  });
}

/** For tests only. */
export function resetErrorLogHandlerForTests(): void {
  installed = false;
}
