import {
  type ClubEndRefusal,
  clubEndRefusalWords,
  DELETE_CLUB,
  LEAVE_CLUB,
  leaveClubBlock,
} from '@huntclub/shared';
import { DoorOpen, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { type ClubEndOutcome, useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { DangerSheet, type DangerOutcome, type DangerSheetBlock } from './DangerSheet';
import type { LocalClub } from './store';

const copy = clubCopy.section;

/** A rule that says no, in place of the confirm step: why, and Billing for a plan that bills. */
function blockOf(refusal: ClubEndRefusal): DangerSheetBlock {
  const words = clubEndRefusalWords(refusal, copy.places);
  return { title: words.title, lines: [words.line], billing: refusal === 'planOn' };
}

/** How a leave or delete went, as the sheet shows it (no signal: the step's own words). */
const outcomeOf =
  (words: { needsSignal: string; failed: string }) =>
  (outcome: ClubEndOutcome): DangerOutcome => {
    if (outcome.status === 'done') return outcome;
    if (outcome.status === 'refused') return { status: 'blocked', block: blockOf(outcome.refusal) };
    return {
      status: 'problem',
      words: outcome.status === 'offline' ? words.needsSignal : words.failed,
    };
  };

/**
 * Whether the roster on this phone (as last synced, offline) already says this account can't
 * leave: the club's only admin (leaveClubBlock). The club service holds the same rule.
 */
function useLeaveBlock(club: LocalClub): ClubEndRefusal | null {
  const { loadMembers } = useClub();
  const [block, setBlock] = useState<ClubEndRefusal | null>(null);
  useEffect(() => {
    let live = true;
    const me = club.memberUserId;
    void loadMembers(club.id).then(
      (roster) => live && setBlock(me ? leaveClubBlock(roster, me, new Date()) : null),
    );
    return () => {
      live = false;
    };
  }, [club.id, club.memberUserId, club.syncedAt, loadMembers]);
  return block;
}

interface ClubEndSheetProps {
  club: LocalClub;
  visible: boolean;
  onClose: () => void;
  /** Left or deleted: the sheet has closed, and the club is ended on this phone. */
  onDone: () => void;
}

/**
 * Leave club (the club's settings, everyone on its roster), in the words the web admin uses too
 * (LEAVE_CLUB): what happens, then Leave club. The club's only admin is told first what to do
 * instead (from the roster on this phone; the club service refuses the same). Needs signal.
 */
export function LeaveClubSheet({ club, visible, onClose, onDone }: ClubEndSheetProps) {
  const { leaveClub } = useClub();
  const block = useLeaveBlock(club);
  return (
    <DangerSheet
      visible={visible}
      onClose={onClose}
      words={{ ...LEAVE_CLUB, title: LEAVE_CLUB.title(club.name) }}
      icon={DoorOpen}
      blocked={block ? blockOf(block) : null}
      run={async () => outcomeOf(LEAVE_CLUB)(await leaveClub(club.id))}
      onDone={onDone}
    />
  );
}

/**
 * Delete club (the club's settings, admins), in the words the web admin uses too (DELETE_CLUB):
 * what goes, then the club's name typed to confirm. While its plan still bills the club service
 * refuses, and the sheet sends the admin to Billing on the web. Needs signal.
 */
export function DeleteClubSheet({ club, visible, onClose, onDone }: ClubEndSheetProps) {
  const { deleteClub } = useClub();
  return (
    <DangerSheet
      visible={visible}
      onClose={onClose}
      words={{ ...DELETE_CLUB, title: DELETE_CLUB.title(club.name) }}
      icon={Trash2}
      typed={{
        label: DELETE_CLUB.typeLabel(club.name),
        expected: club.name,
        autoCapitalize: 'words',
      }}
      run={async () => outcomeOf(DELETE_CLUB)(await deleteClub(club.id))}
      onDone={onDone}
    />
  );
}
