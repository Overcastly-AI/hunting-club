import { useState } from 'react';

/** A form's fields as typed: each a string (an input's value). */
type Fields = Readonly<Record<string, string>>;

const sameFields = <T extends Fields>(a: T, b: T) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

/**
 * The draft rebased on what the club now has: a field the admin left as it was takes the new
 * value, a field they changed keeps theirs. So a save never sends back an older value of a
 * field they never touched (another admin's change, loaded since).
 */
function rebase<T extends Fields>(draft: T, before: T, now: T): T {
  const next: Record<string, string> = { ...now };
  for (const key of Object.keys(now)) {
    if (draft[key] !== before[key]) next[key] = draft[key] ?? '';
  }
  return next as T;
}

/**
 * A form's draft of `saved` (the fields as the club has them, which may load again behind the
 * form: a cached value, then the club service's). Whenever `saved` changes, the draft follows it
 * in every field the admin has not changed (rebase). `dirty`: the draft differs from `saved`
 * (useUnsavedChanges guards it). `reset` starts again from what a save returned.
 */
export function useDraft<T extends Fields>(saved: T) {
  const [state, setState] = useState({ base: saved, draft: saved });
  let current = state;
  // Adjusting state to a new prop while rendering (React's "storing information from previous
  // renders"): the form never shows a frame of the older values.
  if (!sameFields(state.base, saved)) {
    current = { base: saved, draft: rebase(state.draft, state.base, saved) };
    setState(current);
  }
  const edit = (field: keyof T & string, value: string) =>
    setState((s) => ({ ...s, draft: { ...s.draft, [field]: value } }));
  const reset = (next: T) => setState({ base: next, draft: next });
  return { draft: current.draft, dirty: !sameFields(current.draft, current.base), edit, reset };
}
