import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_PROBLEMS,
  DISPLAY_NAME_PURPOSE,
  displayNameProblem,
  errorText,
  INITIALS_HINT,
  INITIALS_MAX,
  INITIALS_PROBLEM,
  isEmailStandInName,
  type Member,
  MEMBER_ACTIONS,
  type MemberJoin,
  NO_CONNECTION,
  parseMemberProfile,
  requestFailedMessage,
  suggestInitials,
} from '@huntclub/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@huntclub/ui/components/dialog';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { BusyButton } from '../components/BusyButton';
import { FormError } from '../components/FormError';
import { formActions, formColumn, formNote } from '../components/formText';
import { LabelledField } from '../components/LabelledField';
import { useBusyAction } from '../components/useBusyAction';

/** Every word the Your name prompt shows. */
export const YOUR_NAME = {
  title: 'Your name',
  standIn: (name: string) =>
    `Members see you as “${name}”, taken from your email. Enter the name you go by.`,
  nameLabel: 'Your name',
  initialsLabel: 'Your initials',
  save: MEMBER_ACTIONS.saveName,
  saving: MEMBER_ACTIONS.savingName,
  keep: (name: string) => `Keep “${name}”`,
  offline: NO_CONNECTION,
  failed: errorText('Could not save your name.'),
  cancel: 'Cancel',
} as const;

/** "Keep" is remembered on this browser only (a convenience; nothing depends on it). */
const keptKey = (userId: string) => `huntclub.yourName.kept.${userId}`;

function wasKept(userId: string): boolean {
  try {
    return localStorage.getItem(keptKey(userId)) === '1';
  } catch {
    return false;
  }
}

function rememberKept(userId: string): void {
  try {
    localStorage.setItem(keptKey(userId), '1');
  } catch {
    // Storage blocked: the prompt shows again next visit, which is harmless.
  }
}

/**
 * Whether to ask the signed-in person for their name: their club name is still the stand-in
 * taken from their email (a seeded admin), and they haven't chosen to keep it here.
 */
export function needsYourName(
  me: Pick<Member, 'userId' | 'displayName'> | undefined,
  email: string | undefined,
): boolean {
  return !!me && isEmailStandInName(me.displayName, email) && !wasKept(me.userId);
}

/** A name form's words: its fields, its button and what it says when the save fails. */
export interface NameFormWords {
  nameLabel: string;
  initialsLabel: string;
  save: string;
  saving: string;
  failed: string;
}

interface NameFormProps {
  initial?: MemberJoin;
  words?: NameFormWords;
  /** Help above the fields. */
  note?: ReactNode;
  onSave: (profile: MemberJoin) => Promise<void>;
  /** What a failed save says, when not `words.failed` or no connection (an admin's Edit name). */
  problem?: (error: unknown) => string;
  /** A second button beside Save (Keep, Cancel). */
  secondary?: ReactNode;
}

/**
 * The name and initials as typed: the initials follow the name (suggestInitials) until they are
 * typed themselves, or from the start when the form opens on a name (`initial`).
 */
function useNameFields(initial: MemberJoin | undefined) {
  const [displayName, setDisplayName] = useState(initial?.displayName ?? '');
  const [initials, setInitials] = useState(initial?.initials ?? '');
  const [initialsEdited, setInitialsEdited] = useState(initial !== undefined);
  const onName = (name: string) => {
    setDisplayName(name);
    if (!initialsEdited) setInitials(suggestInitials(name));
  };
  const onInitials = (typed: string) => {
    setInitialsEdited(true);
    setInitials(typed);
  };
  return { displayName, initials, onName, onInitials };
}

/**
 * What the typed name and initials make: the profile to save (null while either breaks the name
 * rules), and what each field says is wrong. A field says so once the form has been sent
 * (`checked`), or as soon as what is typed can't be right (a name too long, initials that are
 * not).
 */
function nameChecks(displayName: string, initials: string, checked: boolean) {
  const problem = displayNameProblem(displayName);
  const profile = parseMemberProfile({ displayName, initials });
  const nameError = checked || (problem && problem !== 'empty') ? problem : null;
  const initialsError = (checked || initials.trim() !== '') && !profile && !problem;
  return { profile, nameError, initialsError };
}

/** The initials field, with its hint and, when they can't be used, why. */
function InitialsField(props: {
  label: string;
  value: string;
  onChange: (typed: string) => void;
  hasError: boolean;
}) {
  return (
    <LabelledField
      label={props.label}
      hint={INITIALS_HINT}
      error={props.hasError ? INITIALS_PROBLEM : undefined}
    >
      {(a11y) => (
        <Input
          {...a11y}
          required
          maxLength={INITIALS_MAX}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </LabelledField>
  );
}

/**
 * The name and initials form (the one form for a name in the web admin): first-run Your name,
 * the account menu's Your name and an admin's Edit name. Held to the shared name rules
 * (@huntclub/shared names.ts), the same ones the app's name prompt uses. Starts empty, or from
 * `initial` (its initials then stay as typed); `onSave` gets the cleaned name and initials and
 * a failure says no connection or `words.failed`.
 */
export function NameForm(props: NameFormProps) {
  const words = props.words ?? YOUR_NAME;
  const { displayName, initials, onName, onInitials } = useNameFields(props.initial);
  const [checked, setChecked] = useState(false);
  const { busy, failed, run } = useBusyAction();
  const { profile, nameError, initialsError } = nameChecks(displayName, initials, checked);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (!profile) return;
    await run(
      () => props.onSave(profile),
      props.problem ?? ((err) => requestFailedMessage(words.failed, err)),
    );
  };

  return (
    <form className={formColumn} onSubmit={(e) => void submit(e)} noValidate>
      {props.note ? <p className={formNote}>{props.note}</p> : null}
      <LabelledField
        label={words.nameLabel}
        error={nameError ? DISPLAY_NAME_PROBLEMS[nameError] : undefined}
      >
        {(a11y) => (
          <Input
            {...a11y}
            required
            autoComplete="name"
            maxLength={DISPLAY_NAME_MAX}
            value={displayName}
            onChange={(e) => onName(e.target.value)}
          />
        )}
      </LabelledField>
      <InitialsField
        label={words.initialsLabel}
        value={initials}
        onChange={onInitials}
        hasError={initialsError}
      />
      <div className={formActions}>
        <BusyButton type="submit" busy={busy} busyLabel={words.saving}>
          {words.save}
        </BusyButton>
        {props.secondary}
      </div>
      <FormError>{failed}</FormError>
    </form>
  );
}

/**
 * My club → Your name: a small prompt for a member whose name is only their email's stand-in.
 * It saves through the club API's own profile update (PATCH the member).
 */
export function YourNamePrompt(props: {
  api: ClubApi;
  me: Pick<Member, 'userId' | 'displayName' | 'initials'>;
  onDone: () => void;
}) {
  const standIn = props.me.displayName;
  return (
    <section className="grid gap-3" aria-labelledby="your-name">
      <h2 id="your-name" className="m-0 text-title">
        {YOUR_NAME.title}
      </h2>
      <NameForm
        note={`${YOUR_NAME.standIn(standIn)} ${DISPLAY_NAME_PURPOSE}`}
        onSave={async (profile) => {
          await props.api.updateMyProfile(profile);
          props.onDone();
        }}
        secondary={
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              rememberKept(props.me.userId);
              props.onDone();
            }}
          >
            {YOUR_NAME.keep(standIn)}
          </Button>
        }
      />
    </section>
  );
}

/**
 * A name form in a Dialog (480): the account's own Your name, or an admin's Edit name for a
 * member. It starts from the name saved now; Save closes it, Cancel and Esc leave it as it was.
 */
export function NameDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  initial: MemberJoin | undefined;
  words?: NameFormWords;
  problem?: (error: unknown) => string;
  onSave: (profile: MemberJoin) => Promise<void>;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-dialog">
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so it starts from the name saved now each time. */}
        {props.open ? (
          <NameForm
            {...(props.initial ? { initial: props.initial } : {})}
            {...(props.words ? { words: props.words } : {})}
            {...(props.problem ? { problem: props.problem } : {})}
            onSave={async (profile) => {
              await props.onSave(profile);
              props.onOpenChange(false);
            }}
            secondary={
              <Button variant="outline" type="button" onClick={() => props.onOpenChange(false)}>
                {YOUR_NAME.cancel}
              </Button>
            }
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
