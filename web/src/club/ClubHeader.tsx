import { CLUB_SETTINGS } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { Settings } from 'lucide-react';
import { panelSection } from '../map/classes';
import { pageHref } from '../shell/routes';

/**
 * The club panel's first row: the club's name, and for an admin the outline Edit club (gear),
 * which opens Club settings (UI Director, 2026-12-11: the owner could not find them).
 */
export function ClubHeader(props: { name: string; admin: boolean }) {
  return (
    <div className={cn(panelSection, 'flex items-center gap-2')}>
      <p className="m-0 min-w-0 flex-1 truncate text-title">{props.name}</p>
      {props.admin ? (
        <Button asChild variant="outline">
          <a href={pageHref('settings')}>
            <Settings aria-hidden />
            {CLUB_SETTINGS.open}
          </a>
        </Button>
      ) : null}
    </div>
  );
}
