import { clockReadout, OVERDUE_ALERT_LABEL } from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { tapBox, tapFocusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert } from 'lucide-react';
import { type ReactNode } from 'react';
import { Spoken } from '../components/ConditionsStrip';
import { needsYouChip } from './myClubCopy';
import { type ClubViewState } from './useClubView';

/**
 * The sheet's peek leads with what the admin acts on: when the overdue alert goes out (or the
 * most urgent to-do), and a Badge with how many to-dos need them, which opens the list: a 48 x 48
 * button around the 22 tall Badge (tapBox), the peek's row as tall as before.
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
        <button
          type="button"
          // Above the sheet's body, which its taller box reaches into.
          className={cn(tapBox, 'z-1 -my-[calc((var(--ui-hit)-var(--ui-badge))/2)] shrink-0')}
          onClick={() => {
            // Half, scrolled so Needs you is at the top, its heading focused.
            view.sheet.setDetent('half');
            view.sheet.revealed(() => view.needsHeading.current);
          }}
        >
          <Badge variant="warning" className={cn('tabular-nums', tapFocusRing)}>
            <CircleAlert aria-hidden />
            {needsYouChip(todo.length)}
          </Badge>
        </button>
      ) : null}
    </div>
  );
}

/** The editor's draw bar, in the peek or at the top of the panel. */
export function EditBar({ view }: { view: ClubViewState }) {
  return <div ref={view.sheet.setBarSlot} className="min-w-0" />;
}
