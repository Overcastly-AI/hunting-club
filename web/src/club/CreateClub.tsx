import {
  ADMIN_PAGES,
  CLUB_NAME_MAX,
  CREATE_CLUB,
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_PURPOSE,
  INITIALS_HINT,
  INITIALS_MAX,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { formActions, formColumn, formError, formNote } from '../components/formText';
import { LabelledField } from '../components/LabelledField';
import { useCreateClub } from './useCreateClub';

/** One of the create form's text fields: required, with its length cap, hint and problem. */
function CreateField(props: {
  label: string;
  hint?: string;
  error: string | undefined;
  maxLength: number;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <LabelledField
      label={props.label}
      {...(props.hint ? { hint: props.hint } : {})}
      error={props.error}
    >
      {(a11y) => (
        <Input
          {...a11y}
          required
          maxLength={props.maxLength}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </LabelledField>
  );
}

export function CreateClub(props: { api: ClubApi; onCreated: () => void; onCancel?: () => void }) {
  const { fields, busy, error, invalid, form, submit } = useCreateClub(props);
  return (
    <form ref={form} className={formColumn} onSubmit={(e) => void submit(e)} noValidate>
      <CreateField
        label={CREATE_CLUB.clubName}
        error={invalid['club.name']}
        maxLength={CLUB_NAME_MAX}
        {...fields.name}
      />
      <CreateField
        label={CREATE_CLUB.yourName}
        hint={DISPLAY_NAME_PURPOSE}
        error={invalid['admin.displayName']}
        maxLength={DISPLAY_NAME_MAX}
        {...fields.displayName}
      />
      <CreateField
        label={CREATE_CLUB.yourInitials}
        hint={INITIALS_HINT}
        error={invalid['admin.initials']}
        maxLength={INITIALS_MAX}
        {...fields.initials}
      />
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
