import { Button } from '@huntclub/ui/components/button';
import { Lock, UserX, Users } from 'lucide-react';
import { HOME_PATH, pageHref } from '../shell/routes';
import { EmptyState } from './EmptyState';
import { invalidateQueries, QUERIES } from './queryCache';

/** Pages that need a club, before there is one (the same words everywhere). */
export function NoClub() {
  return (
    <EmptyState
      placement="page"
      icon={Users}
      title="Create your club first"
      action={
        <Button asChild>
          <a href={pageHref(HOME_PATH)}>Go to My club</a>
        </Button>
      }
    >
      Stands, zones, the roster and map packs all belong to a club.
    </EmptyState>
  );
}

export const NO_ACCESS_TITLE = "You don't have access to this club";

/**
 * The club service refused the selected club (403) and this account runs no other, e.g.
 * someone else chose it on this browser. The choice is already dropped: "Start a club"
 * opens My club (reloading, so it offers to create one); Sign out is in Account.
 */
export function NoClubAccess(props: { onStart: () => void }) {
  return (
    <EmptyState
      placement="page"
      icon={UserX}
      title={NO_ACCESS_TITLE}
      action={
        <Button asChild>
          <a
            href={pageHref(HOME_PATH)}
            onClick={() => {
              props.onStart();
              invalidateQueries([QUERIES.shell, QUERIES.myClubs]); // the choice was dropped
            }}
          >
            Start a club
          </a>
        </Button>
      }
    >
      This account isn&apos;t an admin of it. If you run your club with another email, sign out from
      Account and sign in with that one.
    </EmptyState>
  );
}

export const ADMINS_ONLY_TITLE = "Only your club's admins see this";

/**
 * The page is the club's admins' (its plan and invoices) and the person is a member who is not
 * one: no request was sent. Says who to ask; the club switcher still opens a club they run.
 */
export function AdminsOnly() {
  return (
    <EmptyState placement="page" icon={Lock} title={ADMINS_ONLY_TITLE}>
      Ask one of them, or choose a club you run in the club menu.
    </EmptyState>
  );
}
