import { Button } from '@huntclub/ui/components/button';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { cn } from '@huntclub/ui/lib/utils';
import { Info } from 'lucide-react';
import { type ReactNode } from 'react';
import { formatWeekday } from '../format';
import { panelSection } from '../map/classes';
import { NO_SUN_YET, overdueLine } from './myClubCopy';

/**
 * Today (redesign spec 6.4): the day, the 3-cell stat row (sunrise, sunset and when the overdue
 * alert goes out) and that rule in one line, its details behind an info button.
 */
export function Today(props: {
  now: number;
  /** The sun times and overdue alert; null until the club is somewhere on the map. */
  conditions: ReactNode | null;
  graceMinutes: number | undefined;
}) {
  return (
    <section className={cn(panelSection, 'grid gap-3')} aria-labelledby="today">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="today" className="m-0 text-title">
          Today
        </h2>
        <span className="text-small text-muted-foreground">{formatWeekday(props.now)}</span>
      </div>
      {props.conditions ?? <p className="m-0 text-body text-muted-foreground">{NO_SUN_YET}</p>}
      {props.graceMinutes === undefined ? null : <OverdueLine graceMinutes={props.graceMinutes} />}
    </section>
  );
}

/** When the overdue alert goes out, in one line; its details button gives the whole rule. */
function OverdueLine(props: { graceMinutes: number }) {
  const words = overdueLine(props.graceMinutes);
  return (
    <div className="flex items-center gap-1">
      <p className="m-0 min-w-0 flex-1 truncate text-small text-muted-foreground">{words.line}</p>
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={words.label}>
                <Info aria-hidden />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>{words.label}</TooltipContent>
        </Tooltip>
        <PopoverContent
          align="end"
          aria-label={words.label}
          className="w-[min(var(--container-hint),calc(100vw-2rem))]"
        >
          <p className="m-0 text-small">{words.details}</p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
