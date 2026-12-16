// A stand's details, opened from its marker on the club map: a Sheet down the right edge from the
// tablet width up and from the bottom on phones (packages/ui Sheet), so the map stays the
// page. Members read it; an admin gets Edit stand, which closes it and opens the stand editor.
import { COMPACT_MEDIA } from '@huntclub/design';
import {
  HARVEST_SEX_LABELS,
  memberNames,
  recentStandHarvests,
  STAND_TYPE_LABELS,
  type Zone,
  type Harvest,
  type Member,
  type Stand,
  standZoneId,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@huntclub/ui/components/sheet';
import { PenLine } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { StandStatus } from '../components/StandStatus';
import { standIcon } from '../components/standIcons';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { formatLocalDay } from '../format';
import { pageHref } from '../shell/routes';
import { MAP_SLOTS } from './slots';

/** What the drawer says when the stand has no shared harvests, or they did not load. */
export const STAND_HARVESTS_EMPTY = 'No harvests shared at this stand yet.';
export const STAND_HARVESTS_UNKNOWN =
  'Harvests could not be loaded. Try again when you are online.';

/**
 * The stand's name, type, status, zone and notes (names, not coordinates: docs/SPEC.md), and
 * the latest harvests members shared from it, in a Sheet (redesign spec 6.4): from the right,
 * 360 wide over the side panel, from the tablet width up; from the bottom on phones. `stand`
 * null: closed. Lists that failed to load are undefined. Esc, the close button and a tap outside
 * close it, and focus goes back to the marker.
 */
export function StandDrawer(props: {
  stand: Stand | null;
  onClose: () => void;
  zones?: readonly Zone[] | undefined;
  harvests?: readonly Harvest[] | undefined;
  members?: readonly Member[] | undefined;
  /** The club's time zone (clubTimeZone): a harvest's day is where the club is. */
  timeZone: string;
  /** Admins: Edit stand, which closes it and opens the stand editor on the map. */
  onEdit?: ((stand: Stand) => void) | undefined;
}) {
  const { stand } = props;
  const phone = useMediaQuery(COMPACT_MEDIA);
  const zone = stand ? zoneLine(stand, props.zones) : undefined;
  return (
    <Sheet
      open={stand !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent side={phone ? 'bottom' : 'right'}>
        {stand ? (
          <>
            <SheetHeader>
              <SheetTitle>{stand.name}</SheetTitle>
              {zone ? <SheetDescription>{zone}</SheetDescription> : null}
            </SheetHeader>
            <div className="grid gap-6 px-4 pb-6">
              <StandDetails {...props} stand={stand} />
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** "In Creek Bottom", or nothing for a stand outside any zone. */
function zoneLine(stand: Stand, zones?: readonly Zone[]) {
  const zoneId = standZoneId(stand, zones ?? []);
  const zone = zoneId ? zones?.find((a) => a.id === zoneId) : undefined;
  return zone ? `In ${zone.name}` : undefined;
}

/** A labelled row of the stand's facts: 48 tall, divided by hairlines. */
function Fact(props: { label: string; children: ReactNode; className?: string }) {
  return (
    <div
      data-slot={MAP_SLOTS.standFact}
      className="grid min-h-hit grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 border-b border-border py-2"
    >
      <dt className="text-small text-muted-foreground">{props.label}</dt>
      <dd className={props.className ?? 'm-0 min-w-0 text-body'}>{props.children}</dd>
    </div>
  );
}

function StandDetails(props: Parameters<typeof StandDrawer>[0] & { stand: Stand }) {
  const { stand } = props;
  const Icon = standIcon(stand.type);
  const notes = stand.notes?.trim();
  return (
    <>
      <dl className="m-0 border-t border-border">
        <Fact label="Type" className="m-0 flex items-center gap-2 text-body">
          <Icon aria-hidden className="size-4 text-muted-foreground" />
          {STAND_TYPE_LABELS[stand.type]}
        </Fact>
        <Fact label="Check-in">
          <StandStatus active={stand.active} />
        </Fact>
        {notes ? (
          <Fact
            label="Notes"
            className="m-0 min-w-0 text-body whitespace-pre-line [overflow-wrap:anywhere]"
          >
            {notes}
          </Fact>
        ) : null}
      </dl>
      {props.onEdit ? (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => props.onEdit!(stand)}
        >
          <PenLine aria-hidden />
          Edit stand
        </Button>
      ) : null}
      <RecentHarvests
        stand={stand}
        harvests={props.harvests}
        members={props.members}
        timeZone={props.timeZone}
      />
    </>
  );
}

function RecentHarvests(props: {
  stand: Stand;
  harvests?: readonly Harvest[] | undefined;
  members?: readonly Member[] | undefined;
  timeZone: string;
}) {
  const id = useId();
  const recent = props.harvests ? recentStandHarvests(props.harvests, props.stand.id) : undefined;
  const name = memberNames(props.members ?? []);
  const note = 'm-0 text-body text-muted-foreground';
  return (
    <section className="grid justify-items-start gap-3" aria-labelledby={id}>
      <h3 id={id} className="m-0 text-section-head text-muted-foreground">
        Recent harvests
      </h3>
      {!recent ? (
        <p className={note}>{STAND_HARVESTS_UNKNOWN}</p>
      ) : recent.length === 0 ? (
        <p className={note}>{STAND_HARVESTS_EMPTY}</p>
      ) : (
        <ul className="m-0 grid list-none self-stretch p-0">
          {recent.map((h) => (
            <li
              key={h.id}
              className="flex min-h-hit items-center gap-3 border-t border-border py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="m-0 text-body font-medium">{h.species.trim()}</p>
                <p className="m-0 text-small text-muted-foreground">
                  {formatLocalDay(h.harvestedAt, props.timeZone)}, {name(h.userId)}
                </p>
              </div>
              <span className="text-small text-muted-foreground">{HARVEST_SEX_LABELS[h.sex]}</span>
            </li>
          ))}
        </ul>
      )}
      <Button asChild variant="outline" size="sm">
        <a href={pageHref('harvests')}>All harvests</a>
      </Button>
    </section>
  );
}
