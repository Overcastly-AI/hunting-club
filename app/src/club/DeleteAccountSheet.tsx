import { ACCOUNT_DELETION, DELETE_ACCOUNT_WORD, soleAdminLine } from '@huntclub/shared';
import { UserRoundX } from 'lucide-react-native';

import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { DangerSheet, type DangerOutcome } from './DangerSheet';

const copy = clubCopy.section;

/**
 * Delete account, for a signed-in hunter (the Club tab's Club account rows), in the words the web
 * admin uses too (ACCOUNT_DELETION): what it removes, then DELETE typed to confirm (DangerSheet).
 * Needs signal: with none it says so and stays open. The only admin of a club that still needs
 * one is refused with that club's line and where to sort it out. Once deleted, the phone is
 * signed out.
 */
export function DeleteAccountSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { deleteAccount } = useClub();
  const run = async (): Promise<DangerOutcome> => {
    const outcome = await deleteAccount();
    if (outcome.status === 'deleted') return { status: 'done' };
    if (outcome.status === 'refused')
      return {
        status: 'blocked',
        block: {
          title: ACCOUNT_DELETION.refusedTitle,
          intro: ACCOUNT_DELETION.refusedIntro,
          lines: outcome.clubs.map((club) => soleAdminLine(club, copy.places)),
          note: ACCOUNT_DELETION.byEmail,
          billing: outcome.clubs.some((club) => club.livePlan),
        },
      };
    return {
      status: 'problem',
      words: outcome.status === 'offline' ? ACCOUNT_DELETION.needsSignal : ACCOUNT_DELETION.failed,
    };
  };
  return (
    <DangerSheet
      visible={visible}
      onClose={onClose}
      words={ACCOUNT_DELETION}
      icon={UserRoundX}
      typed={{
        label: ACCOUNT_DELETION.typeLabel,
        description: ACCOUNT_DELETION.byEmail,
        expected: DELETE_ACCOUNT_WORD,
        autoCapitalize: 'characters',
      }}
      run={run}
    />
  );
}
