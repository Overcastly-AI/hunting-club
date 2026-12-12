// The Roster's member actions for a club admin (UI Director A09, A10): each row's overflow menu
// and the member's detail sheet (a click on the row), both offering Change role, Edit name and
// Remove from club, and the one dialog each opens. The words, the last-admin rule and the guest
// pass days are shared with the app's Members screen (@huntclub/shared memberActions.ts); the club
// API holds the same rules.
import { COMPACT_MEDIA } from '@huntclub/design';
import { nodeId } from '@huntclub/mesh/node-id';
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
  memberActionProblem,
  type Member,
  type MemberRole,
} from '@huntclub/shared';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@huntclub/ui/components/alert-dialog';
import { Button } from '@huntclub/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@huntclub/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import { Input } from '@huntclub/ui/components/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@huntclub/ui/components/sheet';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Ellipsis, ShieldUser, UserRoundMinus, UserRoundPen } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FactList } from '../components/FactList';
import { formError } from '../components/formText';
import { LabelledField } from '../components/LabelledField';
import { useToast } from '../components/Toasts';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';
import { NameDialog, YOUR_NAME, type NameFormWords } from './YourName';

/** What the admin opened for a member: their sheet, or one of the actions' dialogs. */
export type MemberAction = { kind: 'sheet' | 'role' | 'name' | 'remove'; member: Member };

/** Opens one of a member's actions (the menu, the sheet). */
export type OpenMemberAction = (action: MemberAction) => void;

/** The actions in the order the menu and the sheet offer them; Remove last, set apart. */
const ACTIONS = [
  { kind: 'role', label: MEMBER_ACTIONS.changeRole, icon: ShieldUser },
  { kind: 'name', label: MEMBER_ACTIONS.editName, icon: UserRoundPen },
] as const;
const REMOVE = { kind: 'remove', label: MEMBER_ACTIONS.remove, icon: UserRoundMinus } as const;

/**
 * The member's name over the row: a button stretched across the whole row (a click anywhere on
 * it opens the member's sheet), so the keyboard reaches it too. The menu sits above it.
 */
export function MemberRowButton(props: {
  member: Member;
  onOpen: OpenMemberAction;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => props.onOpen({ kind: 'sheet', member: props.member })}
      className={cn(
        'flex min-w-0 items-center gap-3 rounded-sm text-left text-foreground after:absolute after:inset-0',
        focusRing,
      )}
    >
      {props.children}
    </button>
  );
}

/** The row's overflow menu: an ellipsis 44 square (48 on touch) above the row's own button. */
export function MemberMenu(props: { member: Member; onOpen: OpenMemberAction }) {
  const { member } = props;
  const open = (kind: MemberAction['kind']) => props.onOpen({ kind, member });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative z-[1] size-11"
          aria-label={MEMBER_ACTIONS.menu(member.displayName)}
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{member.displayName}</DropdownMenuLabel>
        {ACTIONS.map(({ kind, label, icon: Icon }) => (
          <DropdownMenuItem key={kind} onSelect={() => open(kind)}>
            <Icon aria-hidden />
            {label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => open(REMOVE.kind)}>
          <REMOVE.icon aria-hidden />
          {REMOVE.label}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The member's role in words: "Guest until Dec 20, 2026" for a guest pass. */
export function roleWords(member: Pick<Member, 'role' | 'expiresAt'>): string {
  return member.role === 'guest' && member.expiresAt
    ? `Guest until ${formatDate(member.expiresAt)}`
    : MEMBER_ACTIONS.roles[member.role];
}

/**
 * A member's sheet (a click on their row): who they are, their role, radio and when they
 * joined, then the same actions as the row's menu, as 48 rows. From the right beside the
 * sidebar; from the bottom on a phone.
 */
function MemberSheet(props: {
  member: Member | null;
  me: string | undefined;
  noRadio: string;
  onOpen: OpenMemberAction;
  onClose: () => void;
}) {
  const phone = useMediaQuery(COMPACT_MEDIA);
  const { member } = props;
  return (
    <Sheet open={member !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <SheetContent side={phone ? 'bottom' : 'right'}>
        {member ? (
          <>
            <SheetHeader className="flex-row items-center gap-3">
              <InitialsAvatar name={member.displayName} initials={member.initials} />
              <span className="grid min-w-0 gap-0.5">
                <SheetTitle className="truncate">{member.displayName}</SheetTitle>
                <SheetDescription>
                  {member.userId === props.me ? `${roleWords(member)}. You` : roleWords(member)}
                </SheetDescription>
              </span>
            </SheetHeader>
            <div className="grid gap-6 px-4 pb-6">
              <FactList
                label={MEMBER_ACTIONS.details(member.displayName)}
                facts={[
                  { label: MEMBER_ACTIONS.roleLabel, value: roleWords(member) },
                  {
                    label: 'Radio',
                    value: member.nodeId === undefined ? props.noRadio : nodeId(member.nodeId),
                  },
                  { label: 'Joined', value: formatDate(member.createdAt) },
                ]}
              />
              <div className="grid gap-2">
                {[...ACTIONS, REMOVE].map(({ kind, label, icon: Icon }) => (
                  <Button
                    key={kind}
                    variant="outline"
                    className={cn(
                      'h-hit justify-start',
                      kind === 'remove' && 'border-destructive text-destructive',
                    )}
                    onClick={() => props.onOpen({ kind, member })}
                  >
                    <Icon aria-hidden />
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** What the roster needs to act on its members. */
export interface MemberActionsProps {
  api: ClubApi;
  /** The roster as shown (the last-admin rule counts its admins). */
  roster: readonly Member[];
  /** The signed-in person (their own row says "you"). */
  me: string | undefined;
  noRadio: string;
  action: MemberAction | null;
  onOpen: OpenMemberAction;
  onClose: () => void;
  /** A member as the club now has them (null: removed), to show at once. */
  onChanged: (userId: string, member: Member | null) => void;
}

/** The sheet and the dialog the admin opened (at most one dialog at a time). */
export function MemberActions(props: MemberActionsProps) {
  const { action } = props;
  // The dialog's member stays while it closes; the sheet closes when a dialog opens over it.
  const at = (kind: MemberAction['kind']) => (action?.kind === kind ? action.member : null);
  return (
    <>
      <MemberSheet
        member={at('sheet')}
        me={props.me}
        noRadio={props.noRadio}
        onOpen={props.onOpen}
        onClose={props.onClose}
      />
      <ChangeRoleDialog {...props} member={at('role')} />
      <EditNameDialog {...props} member={at('name')} />
      <RemoveMemberDialog {...props} member={at('remove')} />
    </>
  );
}

type DialogProps = MemberActionsProps & { member: Member | null };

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
function ChangeRoleDialog(props: DialogProps) {
  const { member } = props;
  return (
    <Dialog open={member !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogContent className="max-w-dialog">
        {member ? <ChangeRoleForm {...props} member={member} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ChangeRoleForm(props: DialogProps & { member: Member }) {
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
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const blocked = lastAdminBlock(props.roster, member, { kind: 'role', role });
  const dayProblem = role === 'guest' ? guestPassDayProblem(day, now) : null;
  const days = guestPassDays(now);
  const save = async () => {
    setChecked(true);
    if (blocked || dayProblem) return;
    setBusy(true);
    setFailed(null);
    try {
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
      setBusy(false);
      props.onClose();
    } catch (error) {
      setBusy(false);
      setFailed(memberActionProblem(error));
    }
  };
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
          value={role}
          onChange={(next) => {
            setRole(next);
            setFailed(null);
          }}
        />
        {blocked ? (
          <p className={formError} role="alert">
            {blocked}
          </p>
        ) : null}
        {role === 'guest' ? (
          <LabelledField
            label={MEMBER_ACTIONS.passEnds}
            hint={MEMBER_ACTIONS.passEndsHint}
            error={checked || day !== '' ? dayProblem : null}
            className="max-w-tag"
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                min={days.first}
                max={days.last}
                className="tabular-nums"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            )}
          </LabelledField>
        ) : null}
        {failed ? (
          <p className={formError} role="alert">
            {failed}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={props.onClose}>
          {YOUR_NAME.cancel}
        </Button>
        <BusyButton
          busy={busy}
          busyLabel={MEMBER_ACTIONS.savingRole}
          aria-disabled={blocked ? true : undefined}
          onClick={() => void save()}
        >
          {MEMBER_ACTIONS.saveRole}
        </BusyButton>
      </DialogFooter>
    </>
  );
}

/** Edit name's words: the member's name and initials, not "your". */
const MEMBER_NAME_WORDS: NameFormWords = {
  nameLabel: MEMBER_ACTIONS.nameLabel,
  initialsLabel: MEMBER_ACTIONS.initialsLabel,
  save: MEMBER_ACTIONS.saveName,
  saving: MEMBER_ACTIONS.savingName,
  failed: MEMBER_ACTIONS.failed,
};

/** Edit name: the first-run name form (NameForm) in a Dialog, for the member's name. */
function EditNameDialog(props: DialogProps) {
  const { member } = props;
  const toast = useToast();
  return (
    <NameDialog
      open={member !== null}
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      title={member ? MEMBER_ACTIONS.nameTitle(member.displayName) : MEMBER_ACTIONS.editName}
      description={MEMBER_ACTIONS.nameHelp}
      initial={member ? { displayName: member.displayName, initials: member.initials } : undefined}
      words={MEMBER_NAME_WORDS}
      onSave={async (profile) => {
        if (!member) return;
        const saved = await props.api.updateMemberProfile(member.userId, profile);
        props.onChanged(member.userId, saved);
        toast({ tone: 'success', title: MEMBER_ACTIONS.nameSaved });
      }}
    />
  );
}

/**
 * Remove from club (A09): a decision, naming the person and what it does. The club's last admin
 * can't be removed: the dialog says why, and only Keep them is offered.
 */
function RemoveMemberDialog(props: DialogProps) {
  const { member } = props;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const blocked = member ? lastAdminBlock(props.roster, member, { kind: 'remove' }) : null;
  const close = () => {
    if (busy) return; // the removal is on its way: its answer closes the dialog
    setFailed(null);
    props.onClose();
  };
  const remove = async () => {
    if (!member || blocked) return;
    setBusy(true);
    setFailed(null);
    try {
      await props.api.removeMember(member.userId);
      props.onChanged(member.userId, null);
      toast({
        tone: 'success',
        title: MEMBER_ACTIONS.removed,
        description: MEMBER_ACTIONS.offRoster(member.displayName),
      });
      setBusy(false);
      props.onClose();
    } catch (error) {
      setBusy(false);
      setFailed(memberActionProblem(error));
    }
  };
  return (
    <AlertDialog open={member !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <AlertDialogContent className="max-w-dialog">
        {member ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{MEMBER_ACTIONS.removeTitle(member.displayName)}</AlertDialogTitle>
              <AlertDialogDescription>{MEMBER_ACTIONS.removeEffects[0]}</AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="m-0 grid list-disc gap-2 pl-5 text-body">
              {MEMBER_ACTIONS.removeEffects.slice(1).map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ul>
            {blocked || failed ? (
              <p className={formError} role="alert">
                {blocked ?? failed}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>{MEMBER_ACTIONS.keep}</AlertDialogCancel>
              <BusyButton
                variant="destructive"
                busy={busy}
                busyLabel={MEMBER_ACTIONS.removing}
                disabled={blocked !== null}
                icon={<REMOVE.icon aria-hidden />}
                onClick={() => void remove()}
              >
                {MEMBER_ACTIONS.remove}
              </BusyButton>
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
