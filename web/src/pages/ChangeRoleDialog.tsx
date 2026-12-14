import {
  GUEST_PASS_DEFAULT_DAYS,
  guestPassDayOf,
  guestPassDayProblem,
  guestPassDays,
  guestPassEndOf,
  guestPassLastDay,
  lastAdminBlock,
  MEMBER_ACTIONS,
  MEMBER_ROLES,
  type Member,
  type MemberRole,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@huntclub/ui/components/dialog';
import { Input } from '@huntclub/ui/components/input';
import { useState } from 'react';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FormError } from '../components/FormError';
import { LabelledField } from '../components/LabelledField';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { memberProblem, roleWords, type MemberDialogProps } from './rosterActions';
import { YOUR_NAME } from './YourName';

/** The role choices: Admin, Member and Guest, each with what it lets them do. */
const ROLE_CHOICES = MEMBER_ROLES.map((role) => ({
  value: role,
  label: MEMBER_ACTIONS.roles[role],
  hint: MEMBER_ACTIONS.roleHints[role],
}));

/**
 * Change role (A10): Admin, Member or Guest; a guest's pass ends on a day picked up to a year
 * ahead (the shared rule). Demoting the club's last admin is refused here, with the reason, as
 * the club API refuses it.
 */
export function ChangeRoleDialog(props: MemberDialogProps) {
  const { member } = props;
  return (
    <Dialog open={member !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogContent className="max-w-dialog">
        {member ? <ChangeRoleForm {...props} member={member} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type FormProps = MemberDialogProps & { member: Member };

/** The role picked, a guest pass's last day, what the shared rules refuse, and the save. */
function useChangeRole(props: FormProps) {
  const { member } = props;
  const toast = useToast();
  const [now] = useState(() => new Date());
  const [role, setRole] = useState<MemberRole>(member.role);
  const [day, setDay] = useState(() =>
    member.role === 'guest' && member.expiresAt
      ? guestPassDayOf(member.expiresAt)
      : guestPassLastDay(GUEST_PASS_DEFAULT_DAYS, now),
  );
  const [checked, setChecked] = useState(false);
  const { busy, failed, setFailed, run } = useBusyAction();
  const blocked = lastAdminBlock(props.roster, member, { kind: 'role', role });
  const dayProblem = role === 'guest' ? guestPassDayProblem(day, now) : null;
  const pickRole = (next: MemberRole) => {
    setRole(next);
    setFailed(null);
  };
  const save = async () => {
    setChecked(true);
    if (blocked || dayProblem) return;
    await run(async () => {
      const saved = await props.api.setMemberAccess(
        member.userId,
        role === 'guest' ? { role, expiresAt: guestPassEndOf(day) } : { role },
      );
      props.onChanged(member.userId, saved);
      toast({
        tone: 'success',
        title: MEMBER_ACTIONS.roleChanged,
        description: MEMBER_ACTIONS.nowRole(member.displayName, role),
      });
      props.onClose();
    }, memberProblem(props.onStale));
  };
  const dayError = checked || day !== '' ? dayProblem : null;
  return { now, role, day, setDay, dayError, blocked, busy, failed, pickRole, save };
}

function ChangeRoleForm(props: FormProps) {
  const { member } = props;
  const form = useChangeRole(props);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{MEMBER_ACTIONS.roleTitle(member.displayName)}</DialogTitle>
        <DialogDescription>{roleWords(member)}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <ChoiceGroup<MemberRole>
          label={MEMBER_ACTIONS.roleLabel}
          choices={ROLE_CHOICES}
          value={form.role}
          onChange={form.pickRole}
        />
        <FormError>{form.blocked}</FormError>
        {form.role === 'guest' ? (
          <GuestPassEnds
            now={form.now}
            day={form.day}
            error={form.dayError}
            onChange={form.setDay}
          />
        ) : null}
        <FormError>{form.failed}</FormError>
      </div>
      <DialogFooter>
        <Button variant="outline" disabled={form.busy} onClick={props.onClose}>
          {YOUR_NAME.cancel}
        </Button>
        <BusyButton
          busy={form.busy}
          busyLabel={MEMBER_ACTIONS.savingRole}
          aria-disabled={form.blocked ? true : undefined}
          onClick={() => void form.save()}
        >
          {MEMBER_ACTIONS.saveRole}
        </BusyButton>
      </DialogFooter>
    </>
  );
}

/** A guest pass's last day: a date up to a year ahead (the shared guest pass days). */
function GuestPassEnds(props: {
  now: Date;
  day: string;
  error: string | null;
  onChange: (day: string) => void;
}) {
  const days = guestPassDays(props.now);
  return (
    <LabelledField
      label={MEMBER_ACTIONS.passEnds}
      hint={MEMBER_ACTIONS.passEndsHint}
      error={props.error}
      className="max-w-tag"
    >
      {(field) => (
        <Input
          {...field}
          type="date"
          min={days.first}
          max={days.last}
          className="tabular-nums"
          value={props.day}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </LabelledField>
  );
}
