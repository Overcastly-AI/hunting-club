// Leave club and Delete club (Club settings' Danger zone), in the words the app uses too
// (LEAVE_CLUB, DELETE_CLUB): what happens, then, for Delete club, the club's name typed to
// confirm (DangerDialog). The rules the club service holds are said before asking it, from the
// roster and plan the page has (leaveClubBlock, planKeepsClub), and its own refusal says the same
// (clubEndRefusal), with where to sort it out: Members or Billing. Needs signal.
import {
  ADMIN_PAGES,
  type ClubEndRefusal,
  clubEndRefusal,
  clubEndRefusalWords,
  DELETE_CLUB,
  LEAVE_CLUB,
  NO_CONNECTION,
} from '@huntclub/shared';
import { CreditCard, DoorOpen, Trash2, Users } from 'lucide-react';
import type { ClubApi } from '../api/types';
import { DangerDialog, GoToPage, type DangerBlock, type DangerFailure } from './DangerDialog';
import { WEB_PLACES } from './DeleteAccountDialog';
import { isOffline } from './useAsync';

/** What a rule that says no shows in place of the form: why, and the page to sort it out on. */
function blockOf(refusal: ClubEndRefusal): DangerBlock {
  const words = clubEndRefusalWords(refusal, WEB_PLACES);
  return {
    title: words.title,
    intro: words.line,
    body: (close) =>
      refusal === 'alone' ? null : (
        <div className="flex flex-wrap gap-2">
          {refusal === 'planOn' ? (
            <GoToPage path="billing" label={ADMIN_PAGES.billing} icon={CreditCard} onGo={close} />
          ) : (
            <GoToPage path="roster" label={ADMIN_PAGES.roster} icon={Users} onGo={close} />
          )}
        </div>
      ),
  };
}

/** A failed leave or delete: the club service's refusal as its rule, else no signal or try again. */
const failureFor =
  (failed: string) =>
  (error: unknown): DangerFailure => {
    const refusal = clubEndRefusal(error);
    if (refusal) return { kind: 'blocked', block: blockOf(refusal) };
    return { kind: 'failed', words: isOffline(error) ? NO_CONNECTION : failed };
  };

interface ClubEndProps {
  /** The club's name, as the page shows it. */
  clubName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Said before asking (from the roster and plan as loaded); null when nothing says no. */
  refusal: ClubEndRefusal | null;
  onDone: () => void;
}

export function LeaveClubDialog(props: ClubEndProps & { api: Pick<ClubApi, 'leaveClub'> }) {
  const [intro, ...effects] = LEAVE_CLUB.effects;
  return (
    <DangerDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      words={{ ...LEAVE_CLUB, title: LEAVE_CLUB.title(props.clubName), intro, effects }}
      icon={DoorOpen}
      blocked={props.refusal ? blockOf(props.refusal) : null}
      run={() => props.api.leaveClub()}
      failureOf={failureFor(LEAVE_CLUB.failed)}
      onDone={props.onDone}
    />
  );
}

export function DeleteClubDialog(props: ClubEndProps & { api: Pick<ClubApi, 'deleteClub'> }) {
  const [intro, ...effects] = DELETE_CLUB.effects;
  return (
    <DangerDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      words={{ ...DELETE_CLUB, title: DELETE_CLUB.title(props.clubName), intro, effects }}
      icon={Trash2}
      typed={{
        label: DELETE_CLUB.typeLabel(props.clubName),
        expected: props.clubName,
        autoCapitalize: 'words',
      }}
      blocked={props.refusal ? blockOf(props.refusal) : null}
      run={() => props.api.deleteClub()}
      failureOf={failureFor(DELETE_CLUB.failed)}
      onDone={props.onDone}
    />
  );
}
