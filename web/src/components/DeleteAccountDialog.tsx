// Delete account (App Store 5.1.1(v)), from the account menu or the phone's More sheet: what
// goes and what keeps working, in the words the app uses too (ACCOUNT_DELETION), then the word
// typed to confirm (DangerDialog). While the account is the only admin of a club that needs one,
// the club service refuses and the dialog says which clubs and where to sort them out (Billing,
// Members); nothing was deleted. Done, the admin is signed out (onDeleted).
import {
  ACCOUNT_DELETION,
  ADMIN_PAGES,
  ClubApiRequestError,
  DELETE_ACCOUNT_WORD,
  NO_CONNECTION,
  soleAdminLine,
} from '@huntclub/shared';
import { CreditCard, UserRoundX, Users } from 'lucide-react';
import type { ClubApi } from '../api/types';
import { DangerDialog, GoToPage, type DangerFailure } from './DangerDialog';

/** Where the web admin sends an admin to sort a club out first (its page names). */
export const WEB_PLACES = { billing: ADMIN_PAGES.billing, members: ADMIN_PAGES.roster };

/** What a refused or failed delete says: the clubs to sort out, or why it did not go through. */
function failureOf(error: unknown): DangerFailure {
  if (error instanceof ClubApiRequestError && error.code === 'sole_admin') {
    const clubs = error.clubs;
    return {
      kind: 'blocked',
      block: {
        title: ACCOUNT_DELETION.refusedTitle,
        intro: ACCOUNT_DELETION.refusedIntro,
        note: ACCOUNT_DELETION.byEmail,
        body: (close) => (
          <ul className="m-0 grid list-none gap-4 p-0">
            {clubs.map((club) => (
              <li key={club.id} className="grid gap-2 border-l-2 border-border pl-3">
                <p className="m-0 text-body">{soleAdminLine(club, WEB_PLACES)}</p>
                <div className="flex flex-wrap gap-2">
                  {club.livePlan ? (
                    <GoToPage
                      path="billing"
                      label={ADMIN_PAGES.billing}
                      icon={CreditCard}
                      onGo={close}
                    />
                  ) : null}
                  <GoToPage path="roster" label={ADMIN_PAGES.roster} icon={Users} onGo={close} />
                </div>
              </li>
            ))}
          </ul>
        ),
      },
    };
  }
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
  const [intro, ...effects] = ACCOUNT_DELETION.effects;
  return (
    <DangerDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      words={{ ...ACCOUNT_DELETION, intro, effects }}
      icon={UserRoundX}
      typed={{
        label: ACCOUNT_DELETION.typeLabel,
        hint: ACCOUNT_DELETION.byEmail,
        expected: DELETE_ACCOUNT_WORD,
        autoCapitalize: 'characters',
      }}
      run={() => props.api.deleteMyAccount()}
      failureOf={failureOf}
      onDone={props.onDeleted}
    />
  );
}
