import {
  ADMIN_PAGES,
  CLUB_NAME_MAX,
  checkClubCreate,
  CREATE_CLUB,
  createClubProblem,
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_PURPOSE,
  INITIALS_HINT,
  INITIALS_MAX,
  type ClubCreateField,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { useState, type FormEvent } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { formActions, formColumn, formError, formNote } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';

export function CreateClub(props: { api: ClubApi; onCreated: () => void; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [initials, setInitials] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Partial<Record<ClubCreateField, string>>>({});
  const { ref: form, focusFirstInvalid } = useFirstInvalidFocus();
  /** A field changed: the last send's failure ("No connection") no longer stands (UI review 2026-12-09). */
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A new try: the last one's failure goes, whatever this one finds.
    setError(null);
    // The shared request rule (the server checks the same): it trims and normalizes, and says
    // which part of a field it refuses.
    const checked = checkClubCreate({ name, displayName, initials });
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

  return (
    <form ref={form} className={formColumn} onSubmit={(e) => void submit(e)} noValidate>
      <LabelledField label={CREATE_CLUB.clubName} error={invalid['club.name']}>
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={CLUB_NAME_MAX}
            value={name}
            onChange={(e) => edit(setName)(e.target.value)}
          />
        )}
      </LabelledField>
      <LabelledField
        label={CREATE_CLUB.yourName}
        hint={DISPLAY_NAME_PURPOSE}
        error={invalid['admin.displayName']}
      >
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={DISPLAY_NAME_MAX}
            value={displayName}
            onChange={(e) => edit(setDisplayName)(e.target.value)}
          />
        )}
      </LabelledField>
      <LabelledField
        label={CREATE_CLUB.yourInitials}
        hint={INITIALS_HINT}
        error={invalid['admin.initials']}
      >
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={INITIALS_MAX}
            value={initials}
            onChange={(e) => edit(setInitials)(e.target.value)}
          />
        )}
      </LabelledField>
      <div className={formActions}>
        <BusyButton type="submit" busy={busy} busyLabel={CREATE_CLUB.busy}>
          {CREATE_CLUB.action}
        </BusyButton>
        {props.onCancel ? (
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            {CREATE_CLUB.cancel}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className={formError} role="alert">
          {error}
        </p>
      ) : null}
      <p className={formNote}>{CREATE_CLUB.next(`the ${ADMIN_PAGES.billing} page`)}</p>
    </form>
  );
}
