import {
  checkClubDetails,
  type Club,
  CLUB_NAME_MAX,
  CLUB_SETTINGS,
  clubDetailsDraft,
  type ClubDetailsField,
  LORA_REGIONS,
  loraRegion,
  loraRegionLabel,
  propertyRegion,
  requestFailedMessage,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Sunset } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { FormError } from '../components/FormError';
import { formActions } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';
import { useToast } from '../components/Toasts';
import { useUnsavedChanges } from '../components/unsavedChanges';
import { useBusyAction } from '../components/useBusyAction';
import { useDraft } from '../components/useDraft';
import { SettingsCard } from './settingsCard';

const words = CLUB_SETTINGS.details;

interface ClubDetailsProps {
  api: ClubApi;
  club: Club;
  admin: boolean;
  /** The club is loading again behind the form (a cached value shown): Save waits for it. */
  refreshing: boolean;
  onSaved: (club: Club) => void;
}

/** A field's edit: the draft's new value (a field changed: the last save's failure no longer stands). */
type EditField = (field: ClubDetailsField) => (value: string) => void;

/**
 * The details form's draft, its refused fields and its save (the shared club rules first). The
 * draft follows the club as it loads again in every field not edited (useDraft), so Save never
 * sends back an older value another admin has changed since; leaving with edits asks first.
 */
function useClubDetailsForm(props: ClubDetailsProps) {
  const toast = useToast();
  const { draft, dirty, edit: editDraft, reset } = useDraft(clubDetailsDraft(props.club));
  useUnsavedChanges(dirty);
  const [invalid, setInvalid] = useState<Partial<Record<ClubDetailsField, string>>>({});
  const { busy, failed, setFailed, run } = useBusyAction();
  const { ref: form, focusFirstInvalid } = useFirstInvalidFocus();
  const edit: EditField = (field) => (value) => {
    editDraft(field, value);
    setFailed(null);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(null);
    const checked = checkClubDetails(draft);
    if (!checked.ok) {
      setInvalid(checked.problems);
      focusFirstInvalid();
      return;
    }
    setInvalid({});
    await run(
      async () => {
        const saved = await props.api.updateClub(checked.details);
        reset(clubDetailsDraft(saved));
        props.onSaved(saved);
        toast({ tone: 'success', title: words.saved });
      },
      (error) => requestFailedMessage(words.failed, error),
    );
  };
  return { draft, invalid, busy, failed, form, edit, submit };
}

/**
 * The club's name, radio region and overdue alert, saved together. The same inline checks as
 * Create club (the shared club rules, checkClubDetails); the first refused field takes focus.
 */
export function ClubDetailsCard(props: ClubDetailsProps) {
  const { draft, invalid, busy, failed, form, edit, submit } = useClubDetailsForm(props);
  // Where the property line is: the region the picker offers when the saved one differs.
  const near = propertyRegion(props.club.boundary);
  const disabled = !props.admin;
  return (
    <SettingsCard title={words.title}>
      <form ref={form} className="grid gap-4" onSubmit={(e) => void submit(e)} noValidate>
        <LabelledField label={words.name} error={invalid.name}>
          {(a11y) => (
            <Input
              {...a11y}
              required
              disabled={disabled}
              maxLength={CLUB_NAME_MAX}
              value={draft.name}
              onChange={(e) => edit('name')(e.target.value)}
            />
          )}
        </LabelledField>
        {/* The radio region: admins only (members see a radio's region only in the app's
            Advanced radio settings), in plain words with the code small under it. */}
        {props.admin ? (
          <RegionField region={draft.region} near={near} error={invalid.region} edit={edit} />
        ) : null}
        <OverdueField
          minutes={draft.overdueGraceMinutes}
          disabled={disabled}
          error={invalid.overdueGraceMinutes}
          edit={edit}
        />
        {props.admin ? (
          <div className={formActions}>
            <BusyButton
              type="submit"
              busy={busy}
              busyLabel={words.saving}
              disabled={props.refreshing}
            >
              {words.save}
            </BusyButton>
          </div>
        ) : null}
        <FormError>{failed}</FormError>
      </form>
    </SettingsCard>
  );
}

/** The radio region's picker, its code under it, and the property's own region when it differs. */
function RegionField(props: {
  region: string;
  near: ReturnType<typeof propertyRegion>;
  error: string | undefined;
  edit: EditField;
}) {
  const { region, near, edit } = props;
  return (
    <LabelledField label={words.region} hint={words.regionHint} error={props.error}>
      {(a11y) => (
        <>
          <NativeSelect
            {...a11y}
            required
            wrapperClassName="max-w-phone"
            value={region}
            onChange={(e) => edit('region')(e.target.value)}
          >
            {/* A code saved before the list stays shown until another is picked. */}
            {loraRegion(region) ? null : (
              <NativeSelectOption value={region}>{region}</NativeSelectOption>
            )}
            {LORA_REGIONS.map((r) => (
              <NativeSelectOption key={r.code} value={r.code}>
                {loraRegionLabel(r)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="grid gap-2">
            <span className="text-small text-muted-foreground">{words.regionCode(region)}</span>
            {near && near.code !== region ? (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{words.regionAway(loraRegionLabel(near))}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => edit('region')(near.code)}
                >
                  {words.useRegion(near.place)}
                </Button>
              </span>
            ) : null}
          </span>
        </>
      )}
    </LabelledField>
  );
}

/** The overdue alert's minutes, read as the rule it sets: "Sunset + 30 min". */
function OverdueField(props: {
  minutes: string;
  disabled: boolean;
  error: string | undefined;
  edit: EditField;
}) {
  return (
    <LabelledField label={words.overdue} hint={words.overdueHint} error={props.error}>
      {(a11y) => (
        <span className="flex items-center gap-2 text-body">
          <Sunset aria-hidden className="size-icon shrink-0 text-muted-foreground" />
          <span aria-hidden className="whitespace-nowrap">
            {words.overdueBefore}
          </span>
          <Input
            {...a11y}
            required
            disabled={props.disabled}
            inputMode="numeric"
            wrapperClassName="w-20 shrink-0"
            className="text-right tabular-nums"
            value={props.minutes}
            onChange={(e) => props.edit('overdueGraceMinutes')(e.target.value)}
          />
          <span aria-hidden>{words.overdueAfter}</span>
        </span>
      )}
    </LabelledField>
  );
}
