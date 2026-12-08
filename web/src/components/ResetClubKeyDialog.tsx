// Reset club key (docs/SPEC.md "Channels and onboarding"): a decision for an admin, in the
// words the app uses too (resetClubKeyWords in @huntclub/shared). Asked on
// its own (My club's Club QR codes), or right after the club switched to Zone only, where it is
// recommended so codes from before the switch stop letting older apps join.
import { RESET_CLUB_KEY, resetClubKeyWords, type ResetClubKeyAsk } from '@huntclub/shared';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@huntclub/ui/components/alert-dialog';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from './BusyButton';
import { formError } from './formText';
import { useToast } from './Toasts';

export function ResetClubKeyDialog(props: {
  api: Pick<ClubApi, 'resetClubKey'>;
  ask: ResetClubKeyAsk;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toast = useToast();
  const words = resetClubKeyWords(props.ask);
  const setOpen = (open: boolean) => {
    if (busy) return; // the reset is on its way: its answer closes the dialog
    setFailed(false);
    props.onOpenChange(open);
  };
  const reset = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await props.api.resetClubKey();
      toast({ tone: 'success', title: RESET_CLUB_KEY.done });
      setBusy(false);
      props.onOpenChange(false);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };
  return (
    <AlertDialog open={props.open} onOpenChange={setOpen}>
      <AlertDialogContent className="max-w-[480px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{words.title}</AlertDialogTitle>
          <AlertDialogDescription>{words.why ?? words.effects[0]}</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="m-0 grid list-disc gap-2 pl-5 text-body">
          {(words.why ? words.effects : words.effects.slice(1)).map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
        {failed ? (
          <p className={formError} role="alert">
            {RESET_CLUB_KEY.failed}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{words.cancel}</AlertDialogCancel>
          <BusyButton
            variant="destructive"
            busy={busy}
            busyLabel={RESET_CLUB_KEY.busy}
            icon={<KeyRound aria-hidden />}
            onClick={() => void reset()}
          >
            {words.confirm}
          </BusyButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
