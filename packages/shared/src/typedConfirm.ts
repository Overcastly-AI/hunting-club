// Type-to-confirm (the destructive steps that ask for it: Delete account's DELETE, Delete club's
// club name): one rule for what counts as typed, on the web and in the app.

/** Spaces around it dropped, runs of spaces inside made one, any case. */
const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether `typed` is `expected` (never true for an empty `expected`). */
export const typedToConfirm = (typed: string, expected: string): boolean =>
  normal(expected) !== '' && normal(typed) === normal(expected);
