import {
  GUEST_PASS_DEFAULT_DAYS,
  guestPassEndOf,
  guestPassLastDay,
  lastAdminBlock,
  MEMBER_ACTIONS,
  type MemberRole,
} from '@huntclub/shared';
import { useRef, useState } from 'react';

import type { MyProfile } from '../db/appState';
import { type ClubCallOutcome, useClub } from './ClubProvider';
import type { LocalMember } from './members';

/** Which page of the sheet shows: the member's actions, or one action's own page. */
export type MemberActionStep = 'menu' | 'role' | 'name' | 'remove';

/** What the Members screen says once an action went through. */
export type MemberActionDone = { title: string; detail?: string };

/** The member whose actions the sheet shows, and what it reports back. */
export interface MemberActionsTarget {
  clubId: string;
  member: LocalMember;
  roster: readonly LocalMember[];
  onDone: (done: MemberActionDone) => void;
  onClose: () => void;
}

/** The state and calls behind MemberActionsSheet's pages. */
export type MemberActions = ReturnType<typeof useMemberActions>;

/** Runs one action once at a time; a refusal or no signal stays on the page, said plainly. */
function useOneCallAtATime(onDone: (done: MemberActionDone) => void) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (call: () => Promise<ClubCallOutcome>, done: MemberActionDone) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    const outcome = await call();
    busyRef.current = false;
    setBusy(false);
    if (outcome.status === 'saved') onDone(done);
    else setProblem(outcome.status === 'offline' ? MEMBER_ACTIONS.offline : outcome.reason);
  };
  return { busy, problem, setProblem, run };
}

/** The role being chosen and, for a guest, the pass's length counted from when the sheet opened. */
function useRoleChoice(current: MemberRole) {
  const [role, setRole] = useState<MemberRole>(current);
  const [passDays, setPassDays] = useState<number>(GUEST_PASS_DEFAULT_DAYS);
  const [now] = useState(() => new Date());
  return { role, setRole, passDays, setPassDays, now };
}

/** The page, choices and club calls of one member's actions sheet (MemberActionsSheet). */
export function useMemberActions({ clubId, member, roster, onDone, onClose }: MemberActionsTarget) {
  const { setMemberAccess, renameMember, removeMember } = useClub();
  const [step, setStep] = useState<MemberActionStep>('menu');
  const choice = useRoleChoice(member.role);
  const { role, passDays, now } = choice;
  const name = member.displayName;
  const { busy, problem, setProblem, run } = useOneCallAtATime(onDone);

  const go = (next: MemberActionStep) => {
    setProblem(null);
    setStep(next);
  };
  const close = () => {
    if (!busy) onClose();
  };

  const saveRole = () =>
    run(
      () =>
        setMemberAccess(
          clubId,
          member.userId,
          role === 'guest'
            ? { role, expiresAt: guestPassEndOf(guestPassLastDay(passDays, now)) }
            : { role },
        ),
      { title: MEMBER_ACTIONS.roleChanged, detail: MEMBER_ACTIONS.nowRole(name, role) },
    );
  const remove = () =>
    run(() => removeMember(clubId, member.userId), {
      title: MEMBER_ACTIONS.removed,
      detail: MEMBER_ACTIONS.offRoster(name),
    });
  const rename = (profile: MyProfile) =>
    run(() => renameMember(clubId, member.userId, profile), { title: MEMBER_ACTIONS.nameSaved });

  return {
    step,
    go,
    close,
    busy,
    problem,
    ...choice,
    roleBlock: lastAdminBlock(roster, member, { kind: 'role', role }),
    removeBlock: lastAdminBlock(roster, member, { kind: 'remove' }),
    saveRole,
    remove,
    rename,
  };
}
