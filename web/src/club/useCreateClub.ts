import { checkClubCreate, createClubProblem, type ClubCreateField } from '@huntclub/shared';
import { useState, type FormEvent } from 'react';
import type { ClubApi } from '../api/types';
import { useFirstInvalidFocus } from '../components/LabelledField';

/**
 * One of the form's text fields. A change means the last send's failure ("No connection") no
 * longer stands (UI review 2026-12-09).
 */
function useTextField(clearError: () => void) {
  const [value, setValue] = useState('');
  const onChange = (next: string) => {
    setValue(next);
    clearError();
  };
  return { value, onChange };
}

/**
 * The create club form's fields, and its send: checked by the shared request rule first (the
 * server checks the same), and a refusal said in the create form's words (createClubProblem).
 */
export function useCreateClub(props: { api: ClubApi; onCreated: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const fields = {
    name: useTextField(() => setError(null)),
    displayName: useTextField(() => setError(null)),
    initials: useTextField(() => setError(null)),
  };
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState<Partial<Record<ClubCreateField, string>>>({});
  const { ref: form, focusFirstInvalid } = useFirstInvalidFocus();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A new try: the last one's failure goes, whatever this one finds.
    setError(null);
    // The shared request rule (the server checks the same): it trims and normalizes, and says
    // which part of a field it refuses.
    const checked = checkClubCreate({
      name: fields.name.value,
      displayName: fields.displayName.value,
      initials: fields.initials.value,
    });
    if (!checked.ok) {
      setInvalid(checked.problems);
      focusFirstInvalid();
      return;
    }
    setInvalid({});
    setBusy(true);
    try {
      await props.api.createClub(checked.request);
      props.onCreated();
    } catch (e) {
      setError(createClubProblem(e));
    } finally {
      setBusy(false);
    }
  };

  return {
    fields,
    busy,
    error,
    invalid,
    form,
    submit,
  };
}
