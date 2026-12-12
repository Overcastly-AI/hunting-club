import { clockReadout, OVERDUE_ALERT_LABEL } from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { CircleAlert } from 'lucide-react';
import { type ReactNode } from 'react';
import { Spoken } from '../components/ConditionsStrip';
import { needsYouChip } from './myClubCopy';
import { type ClubViewState } from './useClubView';

/**
 * The sheet's peek leads with what the admin acts on: when the overdue alert goes out (or the
 * most urgent to-do), and a Badge with how many to-dos need them, which opens the list.
 */
export function ClubPeek({ view }: { view: ClubViewState }) {
  const { overdue, facts, club } = view.places;
  const { todo } = view;
  const lead: ReactNode =
    overdue !== undefined ? (
      <Spoken
        wording={{
          short: `${OVERDUE_ALERT_LABEL} ${clockReadout(overdue).short}`,
          spoken: `${OVERDUE_ALERT_LABEL} ${clockReadout(overdue).spoken}`,
        }}
      />
    ) : (
      (todo?.[0]?.title ?? (facts || club.name))
    );
  return (
    <div className="flex min-w-0 items-center gap-2">
      <p className="m-0 min-w-0 flex-1 truncate text-title tabular-nums">{lead}</p>
      {todo?.length ? (
        <Badge asChild variant="warning">
          <button
            type="button"
            className="tabular-nums"
            onClick={() => {
              // Half, scrolled so Needs you is at the top, its heading focused.
              view.sheet.setDetent('half');
              view.sheet.revealed(() => view.needsHeading.current);
            }}
          >
            <CircleAlert aria-hidden />
            {needsYouChip(todo.length)}
          </button>
        </Badge>
      ) : null}
    </div>
  );
}

/** The editor's draw bar, in the peek or at the top of the panel. */
export function EditBar({ view }: { view: ClubViewState }) {
  return <div ref={view.sheet.setBarSlot} className="min-w-0" />;
}
