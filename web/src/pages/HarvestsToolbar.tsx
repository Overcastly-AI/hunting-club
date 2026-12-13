// The Harvests page's controls: the Season picker, the season's dates in a Popover, when the
// harvests were loaded with Refresh, and Export CSV in the header.
import { describeAge, MINUTE_MS, SEASON_BOUNDS, seasonName } from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { Calendar, CircleAlert, Download, RefreshCw } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { LabelledField } from '../components/LabelledField';
import { CUSTOM_RANGE, EXPORT_CSV, rangeLabel, REFRESH, SEASON_DATES } from './harvestsCopy';
import type { SeasonChoice } from './useHarvests';

/** The season's range is refused: the shared rule's words, announced. */
export function RangeAlert(props: { problem: string | null }) {
  return props.problem ? (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden />
      <AlertDescription>{props.problem}</AlertDescription>
    </Alert>
  ) : null;
}

/** The toolbar's Season picker: the recent seasons, then Custom range. */
export function SeasonSelect(props: { choice: SeasonChoice }) {
  const { preset, seasons, pick } = props.choice;
  return (
    <LabelledField label="Season" className="w-tag">
      {(field) => (
        <NativeSelect
          {...field}
          value={preset === null ? CUSTOM_RANGE.value : String(preset)}
          onChange={(e) => pick(e.target.value)}
        >
          {seasons.map((year) => (
            <NativeSelectOption key={year} value={String(year)}>
              {seasonName(year)}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={CUSTOM_RANGE.value}>{CUSTOM_RANGE.label}</NativeSelectOption>
        </NativeSelect>
      )}
    </LabelledField>
  );
}

/**
 * The season's dates on a trigger, and in its Popover a date Input for each end. A range the
 * shared rule refuses is said here while the Popover is open (so it never hides the words).
 */
export function SeasonDates(props: { choice: SeasonChoice }) {
  const { season, rangeOpen, setRangeOpen, setDay, rangeProblem } = props.choice;
  return (
    <Popover open={rangeOpen} onOpenChange={setRangeOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-field tabular-nums">
          <Calendar aria-hidden />
          <span className="sr-only">{SEASON_DATES}: </span>
          {rangeLabel(season)}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        className="grid w-auto max-w-[min(var(--container-hint),calc(100vw-2rem))] gap-3"
        aria-label={SEASON_DATES}
      >
        <DateField
          label="Season starts"
          value={season.from}
          onChange={(from) => setDay('from', from)}
        />
        <DateField label="Season ends" value={season.to} onChange={(to) => setDay('to', to)} />
        {rangeOpen ? <RangeAlert problem={rangeProblem} /> : null}
      </PopoverContent>
    </Popover>
  );
}

/** One end of a custom range: a date Input, labelled. */
function DateField(props: { label: string; value: string; onChange: (day: string) => void }) {
  return (
    <LabelledField label={props.label} className="w-tag max-w-full">
      {(field) => (
        <Input
          {...field}
          type="date"
          min={SEASON_BOUNDS.earliest}
          max={SEASON_BOUNDS.latest}
          className="tabular-nums"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </LabelledField>
  );
}

/** At the toolbar's right: when the harvests on screen were loaded, and Refresh. */
export function RefreshHarvests(props: {
  loadedAt: number | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="ml-auto flex items-center gap-2">
      {props.loadedAt === null ? null : <UpdatedAgo at={props.loadedAt} />}
      <Button variant="ghost" size="sm" onClick={props.onRefresh} disabled={props.loading}>
        <RefreshCw aria-hidden />
        {REFRESH}
      </Button>
    </div>
  );
}

/** "Updated 2 minutes ago", kept current once a minute. */
function UpdatedAgo(props: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, [props.at]);
  return (
    <p className="m-0 text-small text-muted-foreground">
      Updated {describeAge(Math.max(0, now - props.at)).spoken}
    </p>
  );
}

/**
 * Export CSV, in the header whether or not there is anything to export. While there is not, it
 * is disabled and says why: in its accessible description and in a tooltip on hover (the
 * tooltip's trigger is a wrapper, since a disabled button takes no pointer events).
 */
export function ExportButton(props: { onExport: () => void; unavailable: string | null }) {
  const reason = useId();
  const button = (
    <Button
      variant="ghost"
      onClick={props.onExport}
      disabled={props.unavailable !== null}
      aria-describedby={props.unavailable === null ? undefined : reason}
    >
      <Download aria-hidden />
      {EXPORT_CSV}
    </Button>
  );
  if (props.unavailable === null) return button;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <span data-slot="export-unavailable" className="inline-flex">
            {button}
          </span>
        </TooltipTrigger>
        <TooltipContent>{props.unavailable}</TooltipContent>
      </Tooltip>
      <span id={reason} className="sr-only">
        {props.unavailable}
      </span>
    </>
  );
}
