// The shell's state beside the page: the club and its plan, the club switcher, the More sheet
// and the account's dialogs.
import {
  atClubLimit,
  CLUB_SWITCHER,
  requestFailedMessage,
  type SignedInUser,
} from '@huntclub/shared';
import { useEffect, useId, useState } from 'react';
import type { ClubApi } from '../api/types';
import { billingAlert } from '../billingStatus';
import { useToast } from '../components/Toasts';
import { confirmLeave } from '../components/unsavedChanges';
import type { AsyncResult } from '../components/useAsync';
import type { AccountProps } from './Account';
import type { SwitcherState } from './clubIdentity';
import { PAGES, type PagePath } from './routes';
import { useMyClubs, useShellClub, type ShellClub } from './shellClub';
import { useOperator } from './useOperator';

/**
 * Everything the shell round a page shows: the page and Billing's alert for the navigation, the
 * club switcher, the account (menu, More sheet and dialogs) and the More sheet's state.
 */
export function useShell(props: {
  api: ClubApi;
  user: SignedInUser | undefined;
  path: PagePath | null;
  onSignOut: () => void;
}) {
  const menus = useShellMenus(props.onSignOut);
  const club = useShellClub(props.api);
  const { switcher, switches } = useClubSwitcher(props.api, props.user, club, () =>
    menus.setMoreOpen(false),
  );
  const operator = useOperator(props.api);
  const moreSheet = useId();
  const shown = club.status === 'ready' ? club.value : null;
  const current = PAGES.find((p) => p.path === props.path);
  const account: AccountProps = {
    user: props.user,
    me: shown ? shown.me : null,
    noClub: club.status === 'noClub' || shown?.club === null,
    loading: club.status === 'loading',
    onSignOut: menus.signOut,
    onYourName: menus.openYourName,
    onDeleteAccount: menus.openDeleteAccount,
  };
  return {
    nav: { path: props.path, alert: shown ? billingAlert(shown.subscription) : undefined },
    clubName: shown?.club?.name,
    current,
    currentInMore: current && 'inMore' in current ? current : undefined,
    menus,
    moreSheet,
    switcher,
    switches,
    operator,
    account,
  };
}

/**
 * The More sheet, Your name (the first-run name form in a Dialog) and Delete account (its confirm
 * step in an AlertDialog). Opening one from the account menu or the More sheet closes the sheet.
 */
export function useShellMenus(onSignOut: () => void) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Any move to another page (a link, Back, a typed address) closes the More sheet.
  useEffect(() => {
    const close = () => setMoreOpen(false);
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);
  const fromMore = (open: () => void) => () => {
    setMoreOpen(false);
    open();
  };
  return {
    moreOpen,
    setMoreOpen,
    nameOpen,
    setNameOpen,
    deleteOpen,
    setDeleteOpen,
    signOut: fromMore(onSignOut),
    openYourName: fromMore(() => setNameOpen(true)),
    openDeleteAccount: fromMore(() => setDeleteOpen(true)),
  };
}

/**
 * The club switcher's state, and how many switches there have been: each switch to another club
 * mounts the page afresh on it (its own cached data, if any).
 */
export function useClubSwitcher(
  api: ClubApi,
  user: SignedInUser | undefined,
  club: AsyncResult<ShellClub>,
  closeMore: () => void,
): { switcher: SwitcherState; switches: number } {
  const myClubs = useMyClubs(api);
  const toast = useToast();
  const [switches, setSwitches] = useState(0);
  const clubs = myClubs.status === 'ready' ? myClubs.value : [];
  const shown = club.status === 'ready' ? club.value : null;
  const switcher: SwitcherState = {
    shell: shown,
    loading: club.status === 'loading' && myClubs.status === 'loading',
    clubs,
    currentId: shown?.club?.id ?? api.currentClubId(),
    atLimit: atClubLimit(
      clubs.map((m) => m.club),
      user?.userId,
    ),
    // One of the clubs listed: no call, so it works offline. Never touches a radio. The page
    // mounts afresh on the club chosen, so unsaved changes on it ask first; a switch that did not
    // go through says so, and the club shown stays.
    onSwitch: (clubId) => {
      closeMore();
      if (!confirmLeave()) return;
      api.selectClub(clubId).then(
        () => setSwitches((n) => n + 1),
        (error: unknown) =>
          toast({ tone: 'danger', title: requestFailedMessage(CLUB_SWITCHER.failed, error) }),
      );
    },
  };
  return { switcher, switches };
}
