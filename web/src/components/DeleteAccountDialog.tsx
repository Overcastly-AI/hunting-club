// Delete account (App Store 5.1.1(v)), from the account menu or the phone's More sheet: what
// goes and what keeps working, in the words the app uses too (ACCOUNT_DELETION), then the word
// typed to confirm. While the account is the only admin of a club that needs one, the club service
// refuses and the dialog says which clubs and where to sort them out (Billing, Members); nothing was
// deleted. Done, the admin is signed out (onDeleted).
import {
  ACCOUNT_DELETION,
  ADMIN_PAGES,
  ClubApiRequestError,
  deleteAccountConfirmed,
  NO_CONNECTION,
  type SoleAdminClub,
  soleAdminLine,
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
import { Input } from '@huntclub/ui/components/input';
import { CreditCard, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { pageHref } from '../shell/routes';
import { BusyButton } from './BusyButton';
import { formError, formNote } from './formText';
import { LabelledField } from './LabelledField';

/** Where the web admin sends an admin to sort a club out first (its page names). */
const WEB_PLACES = { billing: ADMIN_PAGES.billing, members: ADMIN_PAGES.roster };

type Failure =
  { kind: 'refused'; clubs: readonly SoleAdminClub[] } | { kind: 'failed'; words: string };

/** What a refused or failed delete says: the clubs to sort out, or why it did not go through. */
function failureOf(error: unknown): Failure {
  if (error instanceof ClubApiRequestError && error.code === 'sole_admin')
    return { kind: 'refused', clubs: error.clubs };
  const offline = error instanceof ClubApiRequestError && error.code === 'network';
  return { kind: 'failed', words: offline ? NO_CONNECTION : ACCOUNT_DELETION.failed };
}

export function DeleteAccountDialog(props: {
  api: Pick<ClubApi, 'deleteMyAccount'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The account is gone: sign out (App). */
  onDeleted: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const setOpen = (open: boolean) => {
    if (busy) return; // the delete is on its way: its answer closes the dialog
    setTyped('');
    setFailure(null);
    props.onOpenChange(open);
  };
  const confirmed = deleteAccountConfirmed(typed);
  const remove = async () => {
    if (!confirmed) return;
    setBusy(true);
    setFailure(null);
    try {
      await props.api.deleteMyAccount();
    } catch (error) {
      setBusy(false);
      setFailure(failureOf(error));
      return;
    }
    setBusy(false);
    props.onOpenChange(false);
    props.onDeleted();
  };
  const refused = failure?.kind === 'refused' ? failure.clubs : null;
  return (
    <AlertDialog open={props.open} onOpenChange={setOpen}>
      <AlertDialogContent className="max-w-[520px]">
        {refused ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{ACCOUNT_DELETION.refusedTitle}</AlertDialogTitle>
              <AlertDialogDescription>{ACCOUNT_DELETION.refusedIntro}</AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="m-0 grid list-none gap-4 p-0">
              {refused.map((club) => (
                <li key={club.id} className="grid gap-2 border-l-2 border-border pl-3">
                  <p className="m-0 text-body">{soleAdminLine(club, WEB_PLACES)}</p>
                  <div className="flex flex-wrap gap-2">
                    {club.livePlan ? (
                      <Button asChild variant="outline">
                        <a href={pageHref('billing')} onClick={() => setOpen(false)}>
                          <CreditCard aria-hidden />
                          {ADMIN_PAGES.billing}
                        </a>
                      </Button>
                    ) : null}
                    <Button asChild variant="outline">
                      <a href={pageHref('roster')} onClick={() => setOpen(false)}>
                        <Users aria-hidden />
                        {ADMIN_PAGES.roster}
                      </a>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className={formNote}>{ACCOUNT_DELETION.byEmail}</p>
            <AlertDialogFooter>
              <AlertDialogCancel>{ACCOUNT_DELETION.cancel}</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void remove();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{ACCOUNT_DELETION.title}</AlertDialogTitle>
              <AlertDialogDescription>{ACCOUNT_DELETION.effects[0]}</AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="m-0 grid list-disc gap-2 pl-5 text-body">
              {ACCOUNT_DELETION.effects.slice(1).map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ul>
            <LabelledField label={ACCOUNT_DELETION.typeLabel} hint={ACCOUNT_DELETION.byEmail}>
              {(a11y) => (
                <Input
                  {...a11y}
                  value={typed}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(e) => setTyped(e.target.value)}
                />
              )}
            </LabelledField>
            {failure?.kind === 'failed' ? (
              <p className={formError} role="alert">
                {failure.words}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={busy}>
                {ACCOUNT_DELETION.cancel}
              </AlertDialogCancel>
              <BusyButton
                type="submit"
                variant="destructive"
                busy={busy}
                busyLabel={ACCOUNT_DELETION.busy}
                disabled={!confirmed}
                icon={<Trash2 aria-hidden />}
              >
                {ACCOUNT_DELETION.action}
              </BusyButton>
            </AlertDialogFooter>
          </form>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
