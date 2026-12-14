import {
  clockReadout,
  OVERDUE_ALERT_LABEL,
  READOUT_LABELS,
  type SunReadout,
  type Wording,
} from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { AlarmClock, Sunrise, Sunset } from 'lucide-react';

/** A value as it is shown ("6:52 am", "—") and as it is read ("not known"). */
export function Spoken(props: { wording: Wording }) {
  const { short, spoken } = props.wording;
  if (short === spoken) return <>{short}</>;
  return (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{spoken}</span>
    </>
  );
}

/**
 * The web's conditions (redesign spec 6.4, "Today"): sunrise and sunset (the shared sunReadout,
 * the same cells as the phone's map) and when the club's overdue alert goes out, as one 3-cell
 * stat row in a hairline frame. Sunrise and sunset only, never the legal hours of the hunt. The web
 * holds no forecast, so it has no wind cell.
 */
export function ConditionsStrip(props: {
  sun: SunReadout;
  overdueAt: number | undefined;
  /**
   * The pill's card: borderless, tighter cells and no label icons (the pill shows the next
   * time's icon), so each label and time keeps to one line beside the map's controls.
   */
  compact?: boolean;
}) {
  const compact = props.compact ?? false;
  const cells = [
    { key: 'sunrise', icon: Sunrise, label: READOUT_LABELS.sunrise, wording: props.sun.sunrise },
    { key: 'sunset', icon: Sunset, label: READOUT_LABELS.sunset, wording: props.sun.sunset },
    {
      key: 'overdue',
      icon: AlarmClock,
      label: OVERDUE_ALERT_LABEL,
      wording: clockReadout(props.overdueAt),
    },
  ];
  return (
    <ul
      aria-label="Conditions today"
      className={cn(
        'm-0 grid list-none grid-cols-3 divide-x divide-border rounded-lg p-0',
        !compact && 'border border-border',
      )}
    >
      {cells.map((cell) => (
        <li
          key={cell.key}
          className={cn('grid min-w-0 gap-0.5', compact ? 'px-2.5 py-1' : 'px-3 py-2.5')}
        >
          <span className="flex items-center gap-1.5 truncate text-small text-muted-foreground">
            {compact ? null : <cell.icon aria-hidden className="size-3.5 shrink-0" />}
            {cell.label}
          </span>
          <span className="text-stat whitespace-nowrap tabular-nums">
            <Spoken wording={cell.wording} />
          </span>
        </li>
      ))}
    </ul>
  );
}
