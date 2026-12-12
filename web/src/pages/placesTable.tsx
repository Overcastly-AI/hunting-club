import {
  formatAcres,
  polygonRings,
  UNKNOWN_VALUE,
  type Stand,
  type Zone,
  zoneStandsLabel,
  type ZoneFinding,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { type DataTableColumn } from '@huntclub/ui/components/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Ellipsis, MapPin, Settings } from 'lucide-react';
import type { ReactNode } from 'react';
import { standIcon } from '../components/standIcons';
import { StandStatus } from '../components/StandStatus';
import { ZoneFixNote } from '../components/ZoneFixNote';
import { editOnMyClub, type EditIntent } from '../map/editIntent';
import { ZoneShape as ZoneOutline } from '../map/mapShapes';
import { fitPlan, planBounds, ringsPath } from '../map/plan';
import { HOME_PATH, PAGES } from '../shell/routes';
import { STAND_COLUMN_FRAMES, Tile, ZONE_COLUMN_FRAMES } from './placesCards';

// The Stands and Zones tables' rows and columns (StandsAndZones.tsx).

/** Where the web edits them: My club's map (its name from the routes). */
export const MY_CLUB = PAGES.find((p) => p.path === HOME_PATH)!.label;

/**
 * One place's row: its name opens it in its editor for an admin (UI Director A06: a row opens the
 * edit, not just a selection), else selects it; pointing at the row lights it up on the map.
 */
export interface PlaceRow {
  hot: boolean;
  selected: boolean;
  nameRef: (el: HTMLButtonElement | null) => void;
  select: () => void;
  /** An admin's: opens the place in its editor on My club's map. */
  edit: (() => void) | null;
  hover: (on: boolean) => void;
}

/** A row's data, with its link to the map and whether this admin may edit it. */
interface Linked {
  place: PlaceRow;
  admin: boolean;
}

export interface StandRow extends Linked {
  stand: Stand;
  type: string;
  zone: string;
  status: string;
  active: boolean;
}

export interface ZoneRow extends Linked {
  zone: Zone;
  standCount: number;
  acres: number;
  /** For an admin, what is wrong with a zone saved before the zone rule (kept, to fix). */
  finding: ZoneFinding | undefined;
}

const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;

/** An admin's row name says what it does: "Edit Big Oak Ladder". */
const EDIT_PLACE = 'Edit';

/**
 * A row's name: a button that opens the place in its editor (an admin), or selects the place (the map centres on a stand or fits a zone, and
 * the row stays in view), stretched over its row so the whole row takes the click.
 */
function PlaceName(props: { place: PlaceRow; mark: ReactNode; name: string }) {
  const { place } = props;
  return (
    <button
      ref={place.nameRef}
      type="button"
      {...(place.edit
        ? { 'aria-label': `${EDIT_PLACE} ${props.name}`, onClick: place.edit }
        : { 'aria-pressed': place.selected, onClick: place.select })}
      onFocus={() => place.hover(true)}
      onBlur={() => place.hover(false)}
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-sm text-left text-body font-medium text-foreground after:absolute after:inset-0',
        focusRing,
      )}
    >
      {props.mark}
      <span className="truncate">{props.name}</span>
    </button>
  );
}

/** The actions menu over its stretched row (raised above the name's hit area). */
function PlaceMenu(props: { name: string; place: PlaceRow; edit: EditIntent | null }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative z-[1]"
          aria-label={`Actions for ${props.name}`}
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{props.name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => (props.place.selected ? null : props.place.select())}>
          <MapPin aria-hidden />
          Show on the map
        </DropdownMenuItem>
        {props.edit ? (
          <DropdownMenuItem onSelect={() => editOnMyClub(props.edit!)}>
            <Settings aria-hidden />
            Edit on {MY_CLUB}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Module constants: a column's cell is a component to React, so a new one each render would
// remount every row (losing the scroll target and the pointer under it).
export const STAND_COLUMNS: DataTableColumn<StandRow>[] = [
  {
    ...STAND_COLUMN_FRAMES.name,
    id: 'name',
    accessorFn: (r) => r.stand.name,
    filterFn: 'includesString',
    cell: ({ row: { original: r } }) => {
      const Icon = standIcon(r.stand.type);
      return (
        <PlaceName
          place={r.place}
          name={r.stand.name}
          mark={
            <Tile>
              <Icon aria-hidden />
            </Tile>
          }
        />
      );
    },
  },
  {
    ...STAND_COLUMN_FRAMES.type,
    accessorKey: 'type',
    cell: ({ row: { original: r } }) => muted(r.type),
  },
  {
    ...STAND_COLUMN_FRAMES.zone,
    accessorKey: 'zone',
    // No zone: a muted "—" holds the cell (the stacked row leaves the part out instead).
    cell: ({ row: { original: r } }) =>
      r.zone ? (
        muted(r.zone)
      ) : (
        <span className="text-muted-foreground">
          <span aria-hidden>{UNKNOWN_VALUE}</span>
          <span className="sr-only">No zone</span>
        </span>
      ),
  },
  {
    ...STAND_COLUMN_FRAMES.status,
    accessorKey: 'status',
    cell: ({ row: { original: r } }) => <StandStatus active={r.active} />,
  },
  {
    ...STAND_COLUMN_FRAMES.actions,
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    enableSorting: false,
    cell: ({ row: { original: r } }) => (
      <PlaceMenu
        name={r.stand.name}
        place={r.place}
        edit={r.admin ? { kind: 'stand', id: r.stand.id } : null}
      />
    ),
  },
];

export const ZONE_COLUMNS: DataTableColumn<ZoneRow>[] = [
  {
    ...ZONE_COLUMN_FRAMES.name,
    id: 'name',
    accessorFn: (r) => r.zone.name,
    // A zone to fix makes a tall row: its name keeps 10 px clear of the row's top, so its 48 px
    // touch area (the row's own) never reaches into the row above (UI review 2026-12-09).
    cell: ({ row: { original: r } }) => (
      <div className={cn(r.finding && 'py-2.5')}>
        <PlaceName
          place={r.place}
          name={r.zone.name}
          mark={
            <Tile>
              <ZoneMark zone={r.zone} />
            </Tile>
          }
        />
        {r.finding ? <ZoneFixNote finding={r.finding} className="mt-1 max-w-64 pl-9.5" /> : null}
      </div>
    ),
  },
  {
    ...ZONE_COLUMN_FRAMES.standCount,
    accessorKey: 'standCount',
    cell: ({ row: { original: r } }) => zoneStandsLabel(r.standCount),
  },
  {
    ...ZONE_COLUMN_FRAMES.acres,
    accessorKey: 'acres',
    // With its unit, so a stacked row reads "No stands in it · 3 acres".
    cell: ({ row: { original: r } }) => formatAcres(r.acres),
  },
  {
    ...ZONE_COLUMN_FRAMES.actions,
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    enableSorting: false,
    cell: ({ row: { original: r } }) => (
      <PlaceMenu
        name={r.zone.name}
        place={r.place}
        edit={r.admin ? { kind: 'zone', id: r.zone.id } : null}
      />
    ),
  },
];

/** The tile's box, in px, and the room kept around the shape inside it. */
const SHAPE = { size: 28, pad: 4 } as const;

/** A zone's own outline, drawn as the map draws it (dashed), so the row reads like its place. */
function ZoneMark(props: { zone: Zone }) {
  const bounds = planBounds({ zones: [props.zone], stands: [] });
  const { size, pad } = SHAPE;
  const d = bounds
    ? ringsPath(
        polygonRings(props.zone.boundary),
        fitPlan(bounds, size, size, { top: pad, right: pad, bottom: pad, left: pad }),
      )
    : '';
  return (
    <svg
      className="size-7"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <ZoneOutline d={d} />
    </svg>
  );
}
