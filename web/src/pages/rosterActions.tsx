// The Roster's member actions for a club admin (UI Director A09, A10): each row's overflow menu
// and the member's detail sheet (a click on the row), both offering Change role, Edit name and
// Remove from club (the dialogs each opens: MemberActions.tsx). The words, the last-admin rule and
// the guest pass days are shared with the app's Members screen (@huntclub/shared memberActions.ts);
// the club API holds the same rules.
import { COMPACT_MEDIA } from '@huntclub/design';
import { nodeId } from '@huntclub/mesh/node-id';
import {
  MEMBER_ACTIONS,
  memberActionProblem,
  rosterOutOfDate,
  type Member,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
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
import type { ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { FactList } from '../components/FactList';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';

/** What the admin opened for a member: their sheet, or one of the actions' dialogs. */
export type MemberAction = { kind: 'sheet' | 'role' | 'name' | 'remove'; member: Member };

/** Opens one of a member's actions (the menu, the sheet). */
export type OpenMemberAction = (action: MemberAction) => void;

/** The actions in the order the menu and the sheet offer them; Remove last, set apart. */
const ACTIONS = [
  { kind: 'role', label: MEMBER_ACTIONS.changeRole, icon: ShieldUser },
  { kind: 'name', label: MEMBER_ACTIONS.editName, icon: UserRoundPen },
] as const;
export const REMOVE = {
  kind: 'remove',
  label: MEMBER_ACTIONS.remove,
  icon: UserRoundMinus,
} as const;

/**
 * The member's name over the row: a button stretched across the whole row (a click anywhere on
 * it opens the member's sheet), so the keyboard reaches it too. The menu sits above it. Its own
 * box is at least 48 x 48 too (UI review 2026-12-17): 8 more above and below, taken back in
 * negative margin, so the row is as tall as before.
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
        '-my-2 flex min-w-hit items-center gap-3 rounded-sm py-2 text-left text-foreground after:absolute after:inset-0',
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
export function MemberSheet(props: {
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
        {member ? <MemberSheetBody {...props} member={member} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function MemberSheetBody(props: {
  member: Member;
  me: string | undefined;
  noRadio: string;
  onOpen: OpenMemberAction;
}) {
  const { member } = props;
  return (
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
  /** The club refused a change because the roster shown is out of date: load it again. */
  onStale: () => void;
}

/**
 * A member action's failure in words (memberActionProblem); when the roster shown was out of date
 * (rosterOutOfDate), it loads again, so the next try is made on the club as it is.
 */
export const memberProblem =
  (onStale: () => void) =>
  (error: unknown): string => {
    if (rosterOutOfDate(error)) onStale();
    return memberActionProblem(error);
  };

/** One action's dialog: the member it is open for, or null while closed. */
export type MemberDialogProps = MemberActionsProps & { member: Member | null };
