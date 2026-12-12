import {
  type Club,
  CLUB_SETTINGS,
  DELETE_CLUB,
  LEAVE_CLUB,
  leaveClubBlock,
  planKeepsClub,
  RESET_CLUB_KEY,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { DoorOpen, KeyRound, Trash2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { DeleteClubDialog, LeaveClubDialog } from '../components/ClubEndDialogs';
import { formNote } from '../components/formText';
import { clearQueryCache } from '../components/queryCache';
import { ResetClubKeyDialog } from '../components/ResetClubKeyDialog';
import { useToast } from '../components/Toasts';
import { HOME_PATH, pageHref } from '../shell/routes';
import { useMyMembership } from '../signedInUser';
import { SettingsCard, type SettingsDetails } from './settingsCard';

type DangerStep = 'reset' | 'leave' | 'delete';

interface DangerZoneProps {
  api: ClubApi;
  club: Club;
  details: SettingsDetails;
  admin: boolean;
}

/**
 * The danger zone at the bottom, one row each (what it does, then its button): Reset club key
 * (admins; every Club QR code made before it stops working, ResetClubKeyDialog), Leave club
 * (everyone) and Delete club (admins), each asked with what it means first (ClubEndDialogs).
 */
export function DangerZone(props: DangerZoneProps) {
  const { admin } = props;
  const [open, setOpen] = useState<DangerStep | null>(null);
  return (
    <SettingsCard title={CLUB_SETTINGS.dangerZone} danger>
      <ul className="m-0 grid list-none p-0">
        {admin ? (
          <DangerRow
            name={RESET_CLUB_KEY.action}
            hint={RESET_CLUB_KEY.hint}
            icon={KeyRound}
            onPress={() => setOpen('reset')}
          />
        ) : null}
        <DangerRow
          name={LEAVE_CLUB.action}
          hint={LEAVE_CLUB.hint}
          icon={DoorOpen}
          quiet
          onPress={() => setOpen('leave')}
        />
        {admin ? (
          <DangerRow
            name={DELETE_CLUB.action}
            hint={DELETE_CLUB.hint}
            icon={Trash2}
            onPress={() => setOpen('delete')}
          />
        ) : null}
      </ul>
      <DangerDialogs {...props} open={open} setOpen={setOpen} />
    </SettingsCard>
  );
}

/**
 * The danger zone's dialogs, the one opened shown. Whether a rule already says no comes from the
 * roster and plan as loaded (leaveClubBlock, planKeepsClub); the club service holds the same
 * rules. Done, the page goes to My club, which looks the account's clubs up again.
 */
function DangerDialogs(
  props: DangerZoneProps & { open: DangerStep | null; setOpen: (step: DangerStep | null) => void },
) {
  const { api, club, details, admin, open, setOpen } = props;
  const me = useMyMembership(details.members);
  const toast = useToast();
  const leaveBlock =
    me && details.members ? leaveClubBlock(details.members, me.userId, new Date()) : null;
  const deleteBlock = planKeepsClub(details.subscription) ? 'planOn' : null;
  const opener = (which: DangerStep) => (isOpen: boolean) => setOpen(isOpen ? which : null);
  /**
   * Gone from the club: say so, forget what the pages kept, and look the clubs up again (the
   * shell's, as the change invalidated them: MUTATION_TOUCHES).
   */
  const ended = (done: string) => {
    toast({ tone: 'success', title: done });
    clearQueryCache();
    window.location.hash = pageHref(HOME_PATH);
  };
  return (
    <>
      {admin ? (
        <ResetClubKeyDialog
          api={api}
          ask="reset"
          open={open === 'reset'}
          onOpenChange={opener('reset')}
        />
      ) : null}
      <LeaveClubDialog
        api={api}
        clubName={club.name}
        refusal={leaveBlock}
        open={open === 'leave'}
        onOpenChange={opener('leave')}
        onDone={() => ended(LEAVE_CLUB.done(club.name))}
      />
      {admin ? (
        <DeleteClubDialog
          api={api}
          clubName={club.name}
          refusal={deleteBlock}
          open={open === 'delete'}
          onOpenChange={opener('delete')}
          onDone={() => ended(DELETE_CLUB.done(club.name))}
        />
      ) : null}
    </>
  );
}

/**
 * One step in the danger zone: its name and what it does, its button at the end (under them on a
 * phone). Leave club's button is `quiet` (outlined): it ends only the person's own place in the
 * club; the others end something for everyone.
 */
function DangerRow(props: {
  name: string;
  hint: string;
  icon: LucideIcon;
  quiet?: boolean;
  onPress: () => void;
}) {
  const Icon = props.icon;
  return (
    <li className="grid gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center">
      <p className="m-0 grid gap-1">
        <span className="font-medium">{props.name}</span>
        <span className={formNote}>{props.hint}</span>
      </p>
      <Button
        variant={props.quiet ? 'outline' : 'destructive'}
        className={cn(
          'justify-self-start sm:justify-self-end',
          props.quiet && 'text-destructive [&_svg]:text-destructive',
        )}
        onClick={props.onPress}
      >
        <Icon aria-hidden />
        {props.name}
      </Button>
    </li>
  );
}
