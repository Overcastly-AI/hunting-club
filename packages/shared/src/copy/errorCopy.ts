// The one shape every error message takes, in the app, the web admin and the public site (UI
// Director, 2026-12-12): what happened, then what to do, in plain words. Never the server's own
// text (an error body's `message` is for logs and tests, not for people), never an apology.
//
// No imports: the public site's small form script uses it too.

/** The next step when nothing else helps: the same thing again. */
export const TRY_AGAIN = 'Try again.';

/**
 * An error message: what happened (a sentence), then what to do (a sentence, `Try again.` unless
 * something better applies). Each part ends with its full stop; they are joined by one space.
 */
export const errorText = (happened: string, next: string = TRY_AGAIN): string =>
  `${happened} ${next}`;

/** What the app and the web admin say when a club API call failed for lack of a connection. */
export const NO_CONNECTION = errorText('No connection.', 'Try again when you are online.');
