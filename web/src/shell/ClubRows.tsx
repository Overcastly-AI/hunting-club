import { CLUB_SWITCHER, CREATE_CLUB } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { editOnMyClub } from '../map/editIntent';
import {
  ClubIdentity,
  ClubLimit,
  MemberClub,
  otherClubs,
  ShownMark,
  shownClub,
  shownFirst,
  type SwitcherState,
} from './clubIdentity';
import { listRow } from './listRow';
import { HOME_PATH, pageHref } from './routes';

/** The More sheet's row of the club shown now, for screen readers: "Club: Oak Ridge Hunt Club". */
export const CLUB_ROW_LABEL = 'Club';

/** A club's row in the More sheet: two lines, 48 tall at least. */
const clubRow = cn(listRow, 'h-auto min-h-list-row py-2');

/**
 * The phone's More sheet, its Club section (job A19 on a phone): the club shown now (a row to My
 * club) with `settings` under it (its Club settings row), then each other club the account is in,
 * a tap from being the one shown, and Create another club, or why not. With no club yet, Create
 * club. `onLeave` closes the sheet.
 */
export function ClubRows(props: {
  state: SwitcherState;
  settings: ReactNode;
  onLeave: () => void;
}) {
  const { state, onLeave } = props;
  if (state.loading) return null;
  const shown = shownClub(state);
  if (!shown)
    return (
      <a className={listRow} href={pageHref(HOME_PATH)} onClick={onLeave}>
        <Plus aria-hidden />
        {CREATE_CLUB.action}
      </a>
    );
  return (
    <>
      <a className={clubRow} href={pageHref(HOME_PATH)} aria-current="true" onClick={onLeave}>
        <span className="sr-only">{CLUB_ROW_LABEL}: </span>
        <ClubIdentity
          club={shown.club}
          first={shownFirst(state, shown)}
          plan={shown.subscription}
        />
        <Check aria-hidden className="text-foreground" />
        <ShownMark />
      </a>
      {props.settings}
      {otherClubs(state, shown).map((mine) => (
        <button
          key={mine.club.id}
          type="button"
          className={clubRow}
          onClick={() => state.onSwitch(mine.club.id)}
        >
          <span className="sr-only">{CLUB_SWITCHER.label}: </span>
          <MemberClub mine={mine} />
        </button>
      ))}
      <CreateRow state={state} shownId={shown.club.id} onLeave={onLeave} />
    </>
  );
}

/** Create another club (closing the sheet first), or why the account may make no more. */
function CreateRow(props: { state: SwitcherState; shownId: string; onLeave: () => void }) {
  if (props.state.atLimit)
    return <ClubLimit id={`club-limit-${props.shownId}`} className="px-2 py-3" />;
  return (
    <button
      type="button"
      className={listRow}
      onClick={() => {
        props.onLeave();
        editOnMyClub({ kind: 'newClub' });
      }}
    >
      <Plus aria-hidden />
      {CLUB_SWITCHER.createAnother}
    </button>
  );
}
